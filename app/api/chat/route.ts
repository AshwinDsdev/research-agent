import { NextResponse } from "next/server";
import { createAgent } from "@/lib/agent/graph";
import { HumanMessage, AIMessage } from "@langchain/core/messages";

export const maxDuration = 300; // 5 minutes (Maximum allowed for Vercel Pro, extends local dev limit)
export const dynamic = 'force-dynamic'; // Ensure no static caching


export async function POST(req: Request) {
  try {
    const { messages } = await req.json();

    // Convert UI messages to Langchain message objects
    const langchainMessages = messages.map((m: any) => {
      if (m.role === "user") {
        return new HumanMessage(m.content);
      }
      return new AIMessage(m.content);
    });

    const systemInstruction = new HumanMessage(`System Instruction: You are a ReAct Research Agent powered by Mistral AI.
Your capabilities:
1. Search the web for information using 'web_search'.
2. Extract full text from specific URLs using 'extract_data'.
3. Summarize large blocks of text using 'summarize_text'.
4. Basic arithmetic operations using 'calculator'.

CRITICAL INSTRUCTION: If the user's query is incomplete, ambiguous, or lacks necessary context, DO NOT guess and DO NOT immediately use your tools. Instead, directly ask the user a clarifying question to understand exactly what they need. Only proceed with tools once the request is clear.

Always use your tools when you need to find facts or extract details for a well-defined query. Provide a comprehensive final answer.`);
    
    langchainMessages.unshift(systemInstruction);

    const agent = createAgent();

    // Run the agent
    const initialState = { messages: langchainMessages };
    
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          const eventStream = await agent.streamEvents(initialState, { version: "v2" });
          for await (const event of eventStream) {
            let safeEvent: any = null;

            if (event.event === "on_chat_model_stream") {
              const chunk = event.data.chunk;
              let content = "";
              let reasoning = "";

              if (typeof chunk === "string") {
                content = chunk;
              } else {
                // Extract reasoning tokens based on LangChain standards
                if (chunk?.additional_kwargs?.reasoning) {
                  reasoning += chunk.additional_kwargs.reasoning;
                } else if (chunk?.kwargs?.additional_kwargs?.reasoning) {
                  reasoning += chunk.kwargs.additional_kwargs.reasoning;
                }

                if (typeof chunk?.content === "string") {
                  content = chunk.content;
                } else if (typeof chunk?.kwargs?.content === "string") {
                  content = chunk.kwargs.content;
                } else if (Array.isArray(chunk?.content)) {
                  chunk.content.forEach((c: any) => {
                    if (c.type === "reasoning_content") {
                      reasoning += c.reasoning_content || "";
                    } else if (c.text) {
                      content += c.text;
                    }
                  });
                }
              }
              
              if (content || reasoning) {
                safeEvent = {
                  event: event.event,
                  data: { chunk: { content, reasoning } }
                };
              }
            } else if (event.event === "on_tool_start") {
              safeEvent = {
                event: event.event,
                name: event.name,
                run_id: event.run_id,
                data: { input: event.data.input }
              };
            } else if (event.event === "on_tool_end") {
              safeEvent = {
                event: event.event,
                name: event.name,
                run_id: event.run_id,
                data: { output: typeof event.data.output === 'string' ? event.data.output : "completed" }
              };
            }

            if (safeEvent) {
              const chunk = JSON.stringify(safeEvent) + "\n";
              controller.enqueue(encoder.encode(chunk));
            }
          }
          controller.close();
        } catch (err: any) {
          console.error("Stream execution error:", err);
          const errorEvent = {
            event: "on_chat_model_stream",
            data: { chunk: { content: `\n\n[Agent Error: ${err.message || "An unexpected error occurred during execution."}]` } }
          };
          controller.enqueue(encoder.encode(JSON.stringify(errorEvent) + "\n"));
          controller.close();
        }
      }
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson",
        "Transfer-Encoding": "chunked"
      }
    });

  } catch (error: any) {
    console.error("Agent Error:", error);
    return NextResponse.json(
      { error: "Failed to process request", details: error.message },
      { status: 500 }
    );
  }
}
