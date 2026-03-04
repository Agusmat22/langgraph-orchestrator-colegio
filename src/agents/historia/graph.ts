import "dotenv/config";
import { StateGraph } from "@langchain/langgraph";
import { ChatOpenAI } from "@langchain/openai";
import { StateHistoria, type StateHistoriaType} from "./state";
import { systemPrompt } from "./prompt";

const llm = new ChatOpenAI({ model: "gpt-4o-mini", temperature: 0.3 });

// Nodo único: el profe recibe la pregunta y responde
async function responderHistoria(state: StateHistoriaType) {

  const result = await llm.invoke([
    systemPrompt,
    ...state.pregunta
  ])

  return { respuesta: result.content as string };
}

// Grafo del agente Historia — funciona completamente solo
export const historiaGraph = new StateGraph(StateHistoria)
                                    .addNode("responderHistoria", responderHistoria)
                                    .addEdge("__start__", "responderHistoria")
                                    .addEdge("responderHistoria", "__end__")
                                    .compile();

// ─── Ejecución directa: bun src/agents/historia/graph.ts ─────────────────────
if (import.meta.main) {
    const result = await historiaGraph.invoke({
        pregunta: "¿Cómo afectó la Segunda Guerra Mundial a la economía mundial?",
    });
    console.log("📚 Profe Historia:\n", result.respuesta);
}

//Test: bun run /src/agents/historia/graph.ts 