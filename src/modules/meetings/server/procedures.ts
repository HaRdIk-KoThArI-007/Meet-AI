import { createTRPCRouter, protectedProcedure } from "@/trpc/init";
import { db } from "@/db";
import { agents, meetings } from "@/db/schema";
import { z } from "zod";
import { and, count, desc, eq, getTableColumns, ilike, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
export const meetingsRouter = createTRPCRouter({
   
    getOne: protectedProcedure.input(z.object({ id: z.string() })).query(async ({ input, ctx }) => {
        const [existingMeeting] = await db
        .select({
            ...getTableColumns(agents),
           
        })
        .from(meetings)
        .where(
            and(
                eq(agents.id, input.id),
                eq(agents.userId, ctx.auth.user.id)
            )
        );
        if (!existingMeeting) {
            throw new TRPCError({ code: "NOT_FOUND", message: "Meeting not found" });
        }
        
        //throw new TRPCError({code :"BAD_REQUEST"});
        return existingMeeting;
    
    }),
    getMany: protectedProcedure
        .input(
            z.object({
                page: z.number().default(1),
                pageSize: z
                    .number()
                    .min(1)
                    .max(100)
                    .default(10),
                search: z.string().nullish()
            })
        )
        .query(async ({ ctx, input }) => {
            const { search, page, pageSize } = input;
            const data = await db
                .select({ 
                    ...getTableColumns(meetings),
                    meetingCount: sql<number>`5`
                })
                .from(meetings)
                .where(
                    and(
                        eq(meetings.userId, ctx.auth.user.id),
                        search ? ilike(meetings.name, `%${search}%`) : undefined,
                    )
                )
                .orderBy(desc(meetings.createdAt), desc(meetings.name))
                .limit(pageSize)
                .offset((page - 1) * pageSize);

            const total = await db
                .select({
                    count: count()
                })
                .from(meetings)
                .where(
                    and(
                        eq(meetings.userId, ctx.auth.user.id),
                        search ? ilike(meetings.name, `%${search}%`) : undefined
                    )
                );
            const totalPages = Math.ceil(total[0].count / pageSize);
            return {
                items: data,
                total: total[0].count,
                totalPages,
            };

}),

  
});
