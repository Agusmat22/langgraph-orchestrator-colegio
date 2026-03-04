import "dotenv/config";
import { StateGraph } from "@langchain/langgraph";
import { ChatOpenAI } from "@langchain/openai";
import { StateMatematica, type StateMatematicaType } from "./state";
import { systemPrompt } from "./prompt";

const llm = new ChatOpenAI({ model: "gpt-4o-mini", temperature: 0 });

async function responderMatematica(state: StateMatematicaType) {
  const result = await llm.invoke([
    systemPrompt,
    state.pregunta
  ])
  return { respuesta: result.content as string };
}

export const matematicaGraph = new StateGraph(StateMatematica)
                                .addNode("responderMatematica", responderMatematica)
                                .addEdge("__start__", "responderMatematica")
                                .addEdge("responderMatematica", "__end__")
                                .compile();

// ─── Ejecución directa: bun src/agents/matematica/graph.ts ───────────────────
if (import.meta.main) {
    const result = await matematicaGraph.invoke({
        pregunta: "¿Cómo afectó la Segunda Guerra Mundial a la economía mundial?",
    });
    console.log("➕ Profe Matemática:\n", result.respuesta);
}


//Test: bun run /src/agents/matematica/graph.ts 