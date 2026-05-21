import { tool } from "@langchain/core/tools";
import { z } from "zod";
import * as cheerio from "cheerio";

import { ChatMistralAI } from "@langchain/mistralai";

// 1. Search Tool
export const webSearchTool = tool(
  async ({ query }) => {
    try {
      const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
      const response = await fetch(searchUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.5'
        }
      });

      if (!response.ok) {
        throw new Error(`HTTP Error: ${response.status}`);
      }

      const html = await response.text();
      const $ = cheerio.load(html);

      const results: any[] = [];
      $('.result').each((i, el) => {
        const title = $(el).find('.result__title').text().trim();
        let link = $(el).find('.result__url').attr('href') || "";
        const snippet = $(el).find('.result__snippet').text().trim();

        // Clean DDG redirect URL if present
        if (link.startsWith('//duckduckgo.com/l/?uddg=')) {
          link = decodeURIComponent(link.split('uddg=')[1].split('&')[0]);
        }

        if (title && link) {
          results.push({ title, url: link, snippet });
        }
      });

      const topResults = results.slice(0, 5);

      if (topResults.length === 0) {
        return "No results found.";
      }

      return JSON.stringify(topResults);
    } catch (error: any) {
      return `Failed to search: ${error.message}`;
    }
  },
  {
    name: "web_search",
    description: "Search the web for information based on a query. Returns a list of URLs, titles, and snippets.",
    schema: z.object({
      query: z.string().describe("The search query to look up on the web"),
    }),
  }
);

// 2. Extract Data Tool
export const extractDataTool = tool(
  async ({ url }) => {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        }
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const html = await response.text();
      const $ = cheerio.load(html);

      // Remove scripts, styles, navs, footers
      $('script, style, noscript, nav, footer, header, iframe').remove();

      // Extract text from body
      let text = $('body').text();

      // Clean up whitespace
      text = text.replace(/\s+/g, ' ').trim();

      // Truncate to avoid context window limits if it's too huge
      const maxLength = 8000;
      if (text.length > maxLength) {
        text = text.substring(0, maxLength) + "... [Content Truncated]";
      }

      return text || "No readable text found on this page.";
    } catch (error: any) {
      return `Failed to extract data from ${url}: ${error.message}`;
    }
  },
  {
    name: "extract_data",
    description: "Extract readable text content from a given URL. Use this after finding a relevant URL from the search tool to get the full details.",
    schema: z.object({
      url: z.string().url().describe("The full URL of the webpage to extract text from"),
    }),
  }
);

// 3. Summarize Tool
export const summarizeTool = tool(
  async ({ text, focus }) => {
    try {
      // Using Mistral AI to summarize the text
      const summarizerModel = new ChatMistralAI({
        model: "mistral-small-latest",
        temperature: 0.1,
      });

      const response = await summarizerModel.invoke([
        { role: "system", content: "You are an expert summarizer. Summarize the following text concisely. If a focus is provided, tailor the summary to that focus." },
        { role: "user", content: `Focus: ${focus || "General summary"}\n\nText to summarize:\n${text}` }
      ]);

      return response.content as string;
    } catch (error: any) {
      return `Failed to summarize: ${error.message}`;
    }
  },
  {
    name: "summarize_text",
    description: "Summarize a large block of text. Useful for condensing extracted data into key points.",
    schema: z.object({
      text: z.string().describe("The large text block to summarize"),
      focus: z.string().optional().describe("An optional specific topic to focus the summary on"),
    }),
  }
);

// 4. Calculator Tool
export const calculatorTool = tool(
  async ({ expression }) => {
    try {
      // Basic calculator using Function for arithmetic
      // Validating input to only allow digits, spaces, and basic operators
      if (!/^[\d\s\+\-\*\/\(\)\.]+$/.test(expression)) {
        throw new Error("Invalid expression. Only numbers and basic operators (+, -, *, /, (), .) are allowed.");
      }
      // eslint-disable-next-line no-new-func
      const result = new Function(`return ${expression}`)();
      return String(result);
    } catch (error: any) {
      return `Failed to calculate: ${error.message}`;
    }
  },
  {
    name: "calculator",
    description: "Evaluate basic mathematical expressions. Supports addition, subtraction, multiplication, division, and parentheses.",
    schema: z.object({
      expression: z.string().describe("The mathematical expression to evaluate (e.g., '2 + 2 * (3 - 1)')"),
    }),
  }
);

export const tools = [webSearchTool, extractDataTool, summarizeTool, calculatorTool];
