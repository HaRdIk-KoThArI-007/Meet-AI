import {betterAuth} from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "@/db";
import * as schema from "@/db/schema";
export const auth = betterAuth({
    emailAndPassword: { 
        enabled: true, 
      },
    database: drizzleAdapter(db, {
        provider: "pg", 
        schema :{
            ...schema,
        }
    }),
    trustedOrigins: [
        "http://localhost:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:3001"
    ]
})