import "dotenv/config";
import { StateGraph } from "@langchain/langgraph";
import { ChatOpenAI } from "@langchain/openai";
import { StateIngles, type StateInglesType } from "./state";
import {  systemPrompt } from "./prompt";

const llm = new ChatOpenAI({ model: "gpt-4o-mini", temperature: 0.5 });

async function responderIngles(state: StateInglesType) {
  const result = await llm.invoke([
    systemPrompt,
    state.pregunta
  ]);
  return { respuesta: result.content as string };
}

export const inglesGraph = new StateGraph(StateIngles)
                            .addNode("responderIngles", responderIngles)
                            .addEdge("__start__", "responderIngles")
                            .addEdge("responderIngles", "__end__")
                            .compile();

// ─── Ejecución directa: bun src/agents/ingles/graph.ts ───────────────────────
if (import.meta.main) {
  const result = await inglesGraph.invoke({
    pregunta: "¿Cómo afectó la Segunda Guerra Mundial a la economía mundial?",
  });
  console.log("🔤 Profe Inglés:\n", result.respuesta);
}

//Test: bun run /src/agents/ingles/graph.ts 