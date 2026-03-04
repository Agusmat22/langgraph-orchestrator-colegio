import { StateSchema } from "@langchain/langgraph";
import z from "zod";


export const StateIngles =  new StateSchema({
    pregunta: z.string(),
    respuesta: z.string()
})

export type StateInglesType = typeof StateIngles.State;