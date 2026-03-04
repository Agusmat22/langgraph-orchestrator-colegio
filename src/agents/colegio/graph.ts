
import "dotenv/config";
import { StateGraph, Send } from "@langchain/langgraph";
import { ChatOpenAI } from "@langchain/openai";
import { z } from "zod";

import { historiaGraph } from "../historia/graph";
import { matematicaGraph } from "../matematica/graph";
import { inglesGraph } from "../ingles/graph";

import {
  ColegioStateSchema,
  WorkerColegioStateSchema,
  type ColegioState,
  type WorkerColegioState,
} from "./state";
import { colegioPrompt, sintetizadorPrompt } from "./prompt";

const llm = new ChatOpenAI({ model: "gpt-4o-mini", temperature: 0 });

const asignacionesSchema = z.object({
    asignaciones: z.array(
        z.object({
        materia: z.enum(["historia", "matematica", "ingles"]),
        pregunta: z.string(),
        })
    ),
});
const plannerLLM = llm.withStructuredOutput(asignacionesSchema);

// Nodo 1: Orquestador — decide qué profes convocar
async function colegioOrquestador(state: ColegioState) {
    console.log(`\n🏫 Colegio recibió: "${state.preguntaAlumno}"`);
    const result = await plannerLLM.invoke(colegioPrompt(state.preguntaAlumno));
    console.log(`📋 Profes convocados: ${result.asignaciones.map(a => a.materia).join(", ")}`);
    return { asignaciones: result.asignaciones };
}

// Nodo 2: Worker — recibe solo `asignacion`, invoca el grafo del profe,
// y retorna respuestasProfes que el reducer del estado global va a concatenar
async function workerProfe(state: WorkerColegioState) {
    const { materia, pregunta } = state.asignacion;
    console.log(`  ✍️  Profe ${materia} trabajando...`);

    let respuesta: string;

    if (materia === "historia") {
        const r = await historiaGraph.invoke({ pregunta: pregunta });
        respuesta = r.respuesta;
    } else if (materia === "matematica") {
        const r = await matematicaGraph.invoke({ pregunta: pregunta });
        respuesta = r.respuesta;
    } else {
        const r = await inglesGraph.invoke({ pregunta: pregunta });
        respuesta = r.respuesta;
    }

    // ⭐ Escribe directo al canal del grafo padre — el reducer concat se encarga
    return {
        respuestasProfes: [{ materia, respuesta }],
    };
}

// Nodo 3: Sintetizador — combina todas las respuestas
async function sintetizador(state: ColegioState) {
    console.log(`\n📋 Sintetizando ${state.respuestasProfes.length} respuestas...`);
    const result = await llm.invoke(
        sintetizadorPrompt(state.preguntaAlumno, state.respuestasProfes)
    );
    return { informeFinal: result.content as string };
}

// Edge condicional — lanza un Send() por cada asignación (ejecución paralela)
function lanzarWorkers(state: ColegioState) {
  return state.asignaciones.map(
    (asignacion) => new Send("workerProfe", { asignacion })
  );
}

export const colegioGraph = new StateGraph(ColegioStateSchema)
                                .addNode("colegioOrquestador", colegioOrquestador)
                                .addNode("workerProfe", workerProfe, { input: WorkerColegioStateSchema })
                                .addNode("sintetizador", sintetizador)
                                .addEdge("__start__", "colegioOrquestador")
                                .addConditionalEdges("colegioOrquestador", lanzarWorkers, ["workerProfe"])
                                .addEdge("workerProfe", "sintetizador")
                                .addEdge("sintetizador", "__end__")
                                .compile();

if (import.meta.main) {
    const result = await colegioGraph.invoke({
        preguntaAlumno: "¿Cómo afectó la Segunda Guerra Mundial a la economía mundial?",
    });
    console.log("\n" + "=".repeat(60));
    console.log("📄 INFORME FINAL:\n");
    console.log(result.informeFinal);
}