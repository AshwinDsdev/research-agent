"use client";

import { useState, useRef, useEffect } from "react";
import { Send, Bot, User, Sparkles, Loader2, Database, Globe, FileText } from "lucide-react";

type ToolCall = {
  id: string;
  name: string;
  input: any;
  output?: any;
  status: "running" | "completed";
};

type Message = {
  role: "assistant" | "user";
  content: string;
  reasoning?: string;
  toolCalls?: ToolCall[];
};

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([
    { role: "assistant", content: "Hello! I am your Mistral ReAct Research Agent. Let me know what you'd like me to investigate, and I'll handle the searching, extracting, and summarizing for you." }
  ]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    
    const userMessage: Message = { role: "user", content: input };
    const newMessages = [...messages, userMessage];
    
    setMessages(newMessages);
    setInput("");
    setIsLoading(true);

    let assistantMessageContent = "";
    let assistantReasoningContent = "";
    let currentToolCalls: ToolCall[] = [];

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Skip the initial welcome message if needed, but it's fine to pass history
        body: JSON.stringify({ messages: newMessages }),
      });

      if (!response.ok) {
        throw new Error("Failed to fetch response");
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error("No reader available");
      
      const decoder = new TextDecoder();

      setMessages((prev) => [...prev, { role: "assistant", content: "", toolCalls: [] }]);

      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const event = JSON.parse(line);
            
            if (event.event === "on_chat_model_stream") {
              const chunk = event.data.chunk;
              
              if (chunk.reasoning) {
                assistantReasoningContent += chunk.reasoning;
              }
              if (chunk.content) {
                assistantMessageContent += chunk.content;
              }
            } else if (event.event === "on_tool_start") {
               currentToolCalls.push({ name: event.name, input: event.data.input, status: "running", id: event.run_id });
            } else if (event.event === "on_tool_end") {
               const idx = currentToolCalls.findIndex(t => t.id === event.run_id);
               if (idx !== -1) {
                 currentToolCalls[idx].status = "completed";
                 // we won't print full output because it might be massive, but we can mark completed
               }
            }

            setMessages((prev) => {
              const newMsgs = [...prev];
              // The last message is the one currently streaming
              const lastIndex = newMsgs.length - 1;
              newMsgs[lastIndex] = { 
                role: "assistant", 
                content: assistantMessageContent,
                reasoning: assistantReasoningContent,
                // Create a fresh clone of tool calls to trigger re-renders
                toolCalls: JSON.parse(JSON.stringify(currentToolCalls))
              };
              return newMsgs;
            });
            
          } catch (e) {
            console.error("Error parsing stream chunk", e, line);
          }
        }
      }
    } catch (error) {
      console.error(error);
      if (!assistantMessageContent && currentToolCalls.length === 0) {
        setMessages((prev) => [
          ...prev, 
          { role: "assistant", content: "Sorry, I encountered an error. Please ensure your network connection and API keys are set correctly." }
        ]);
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex h-screen bg-neutral-950 text-neutral-100 overflow-hidden font-sans selection:bg-indigo-500/30 selection:text-indigo-200">
      
      {/* Sidebar */}
      <div className="hidden md:flex w-72 flex-col bg-neutral-900/50 border-r border-neutral-800/50 backdrop-blur-xl z-20">
        <div className="p-5 border-b border-neutral-800/50 flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <h1 className="font-semibold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-indigo-100 to-indigo-300">
            Research AI
          </h1>
        </div>
        
        <div className="p-4 flex-1">
          <button className="w-full bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-300 border border-indigo-500/20 transition-all text-sm font-medium py-2.5 rounded-xl shadow-sm flex items-center justify-center gap-2 group">
            <span className="group-hover:scale-110 transition-transform">+</span> New Session
          </button>

          <div className="mt-8 space-y-4">
            <h3 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider px-2">Agent Capabilities</h3>
            <ul className="space-y-2">
              <li className="flex items-center gap-3 text-sm text-neutral-400 px-2 py-1.5 rounded-lg hover:bg-neutral-800/50 transition-colors">
                <Globe className="w-4 h-4 text-blue-400" /> Web Search
              </li>
              <li className="flex items-center gap-3 text-sm text-neutral-400 px-2 py-1.5 rounded-lg hover:bg-neutral-800/50 transition-colors">
                <Database className="w-4 h-4 text-emerald-400" /> Data Extraction
              </li>
              <li className="flex items-center gap-3 text-sm text-neutral-400 px-2 py-1.5 rounded-lg hover:bg-neutral-800/50 transition-colors">
                <FileText className="w-4 h-4 text-amber-400" /> Summarization
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col relative overflow-hidden bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] bg-fixed bg-neutral-950/95 bg-blend-multiply">
        
        {/* Header */}
        <header className="h-16 shrink-0 flex items-center justify-between px-6 border-b border-neutral-800/50 bg-neutral-950/80 backdrop-blur-xl z-10">
          <h2 className="text-sm font-medium text-neutral-300 flex items-center gap-2">
            Mistral AI
            <span className="px-2 py-0.5 rounded-full bg-neutral-800 text-[10px] text-neutral-400 border border-neutral-700">ReAct Flow</span>
          </h2>
          <div className="flex items-center gap-2 bg-emerald-500/10 px-3 py-1.5 rounded-full border border-emerald-500/20">
             <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
             <span className="text-xs text-emerald-400 font-medium tracking-wide">Agent Ready</span>
          </div>
        </header>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 md:p-8 scroll-smooth min-h-0">
          <div className="max-w-3xl mx-auto space-y-8">
            {messages.map((msg, idx) => (
              <div key={idx} className={`flex gap-4 ${msg.role === "user" ? "justify-end" : "justify-start"} animate-in slide-in-from-bottom-2 fade-in duration-300 ease-out`}>
                
                {msg.role === "assistant" && (
                  <div className="w-9 h-9 rounded-full bg-neutral-900 border border-neutral-700 flex items-center justify-center shrink-0 mt-1 shadow-sm">
                    <Bot className="w-4.5 h-4.5 text-indigo-400" />
                  </div>
                )}
                
                <div className={`px-5 py-3.5 max-w-[85%] leading-relaxed ${
                  msg.role === "user" 
                    ? "bg-indigo-600 text-white shadow-lg shadow-indigo-900/20 rounded-2xl rounded-tr-sm" 
                    : "bg-neutral-900/80 backdrop-blur-sm border border-neutral-800 text-neutral-200 shadow-sm rounded-2xl rounded-tl-sm"
                }`}>
                  {msg.toolCalls && msg.toolCalls.length > 0 && (
                    <div className="mb-3 space-y-2">
                      {msg.toolCalls.map(tc => (
                        <div key={tc.id} className="text-xs bg-neutral-800/80 rounded-md p-2 border border-neutral-700 font-mono text-neutral-400 max-w-full overflow-hidden">
                           <div className="flex items-center gap-2 mb-1 text-indigo-300">
                             {tc.status === "running" ? <Loader2 className="w-3 h-3 animate-spin" /> : <Database className="w-3 h-3 text-emerald-400"/>}
                             <span>{tc.name}</span>
                           </div>
                           <div className="truncate text-neutral-500 opacity-80" title={JSON.stringify(tc.input)}>
                             {JSON.stringify(tc.input)}
                           </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {msg.reasoning && (
                    <details className="mb-4 bg-neutral-800/40 rounded-lg border border-neutral-700/50 group">
                      <summary className="text-[13px] font-medium text-neutral-400 p-3 cursor-pointer select-none flex items-center gap-2 hover:text-neutral-300 transition-colors">
                        <Sparkles className="w-3.5 h-3.5 text-purple-400 group-open:text-indigo-400 transition-colors" />
                        Thinking Process
                      </summary>
                      <div className="p-3 pt-0 text-[13.5px] text-neutral-400 whitespace-pre-wrap font-mono leading-relaxed border-t border-neutral-700/30">
                        {msg.reasoning}
                      </div>
                    </details>
                  )}
                  {msg.content ? (
                    <p className="text-[15px] whitespace-pre-wrap">{msg.content}</p>
                  ) : msg.role === "assistant" && msg.toolCalls?.some(tc => tc.status === "running") ? (
                    <div className="flex items-center gap-2 text-neutral-400">
                      <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
                      <p className="text-[14px] italic animate-pulse">Thinking...</p>
                    </div>
                  ) : null}
                </div>
                
                {msg.role === "user" && (
                  <div className="w-9 h-9 rounded-full bg-neutral-800 border border-neutral-700 flex items-center justify-center shrink-0 mt-1 shadow-sm">
                    <User className="w-4.5 h-4.5 text-neutral-300" />
                  </div>
                )}
              </div>
            ))}

            {isLoading && (
              <div className="flex gap-4 justify-start animate-in fade-in duration-300">
                <div className="w-9 h-9 rounded-full bg-neutral-900 border border-neutral-700 flex items-center justify-center shrink-0">
                  <Bot className="w-4.5 h-4.5 text-indigo-400" />
                </div>
                <div className="px-5 py-3.5 rounded-2xl rounded-tl-sm bg-neutral-900/80 backdrop-blur-sm border border-neutral-800 text-neutral-400 flex items-center gap-3 shadow-sm">
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
                  <span className="text-[15px] bg-clip-text text-transparent bg-gradient-to-r from-neutral-300 to-neutral-500 animate-pulse">
                    Thinking, searching, extracting...
                  </span>
                </div>
              </div>
            )}
            
            {/* Spacer to push content above the absolute input area */}
            <div className="h-32 md:h-40 shrink-0" />
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Input Area */}
        <div className="absolute bottom-0 w-full bg-gradient-to-t from-neutral-950 via-neutral-950/90 to-transparent pt-12 pb-8 px-4 md:px-0">
          <div className="max-w-3xl mx-auto relative">
            <form onSubmit={handleSubmit} className="relative flex items-end gap-3 bg-neutral-900/80 backdrop-blur-xl border border-neutral-700/60 rounded-3xl p-2.5 shadow-2xl focus-within:border-indigo-500/50 focus-within:ring-2 focus-within:ring-indigo-500/20 transition-all duration-300">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask the research agent a question..."
                className="w-full bg-transparent border-0 focus:ring-0 text-neutral-100 placeholder:text-neutral-500 resize-none min-h-[44px] max-h-32 py-2.5 px-4 text-[15px]"
                rows={1}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit(e);
                  }
                }}
              />
              <button 
                type="submit"
                disabled={!input.trim() || isLoading}
                className="h-11 w-11 shrink-0 bg-indigo-600 hover:bg-indigo-500 disabled:bg-neutral-800 disabled:text-neutral-600 text-white rounded-full flex items-center justify-center transition-all duration-200 mb-0.5 mr-0.5 group disabled:shadow-none shadow-lg shadow-indigo-900/30"
              >
                <Send className="w-4.5 h-4.5 ml-1 group-disabled:ml-0 transition-all" />
              </button>
            </form>
            <div className="text-center mt-4 text-[11px] font-medium tracking-wide text-neutral-500/80 uppercase">
              Agent capabilities: Web Search • Extract Data • Summarize
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
