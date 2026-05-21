import { StateGraph, START, END, MessagesAnnotation } from "@langchain/langgraph";
import { ChatMistralAI } from "@langchain/mistralai";
import { ToolNode } from "@langchain/langgraph/prebuilt";
import { tools } from "./tools";

// Define the ReAct agent graph
export function createAgent() {
  // 1. Initialize the model
  const model = new ChatMistralAI({
    model: "mistral-small-latest",
    temperature: 0.2,
  }).bindTools(tools);

  // 2. Define the agent node (Think / Act)
  const callModel = async (state: typeof MessagesAnnotation.State) => {
    const response = await model.invoke(state.messages);
    return { messages: [response] };
  };

  // 3. Define the tools node (Observe)
  const toolNode = new ToolNode(tools);

  // 4. Define the conditional routing logic
  const shouldContinue = (state: typeof MessagesAnnotation.State) => {
    const messages = state.messages;
    const lastMessage = messages[messages.length - 1];

    // If the LLM makes a tool call, route to the "tools" node
    if ("tool_calls" in lastMessage && Array.isArray(lastMessage.tool_calls) && lastMessage.tool_calls.length > 0) {
      return "tools";
    }

    // Otherwise, we are done
    return END;
  };

  // 5. Build the workflow graph
  const workflow = new StateGraph(MessagesAnnotation)
    .addNode("agent", callModel)
    .addNode("tools", toolNode)
    .addEdge(START, "agent")
    .addConditionalEdges("agent", shouldContinue, {
      tools: "tools",
      [END]: END,
    })
    .addEdge("tools", "agent"); // After tools complete, go back to agent

  // Compile the graph
  return workflow.compile();
}
