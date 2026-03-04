import { StateSchema } from "@langchain/langgraph";
import z from "zod";


export const StateMatematica = new StateSchema({
    pregunta: z.string(),
    respuesta: z.string()
});

export type StateMatematicaType = typeof StateMatematica.State;