import { createTRPCRouter, premiumProcedure, protectedProcedure } from "@/trpc/init";
import { db } from "@/db";
import { agents, meetings } from "@/db/schema";
import { z } from "zod";
import { and, count, desc, eq, getTableColumns, ilike, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { meetingsInsertSchema, meetingsUpdateSchema } from "../schemas";
import { MeetingStatus } from "../types";
import { StreamVideo } from "@/lib/stream-video";
import { streamChat } from "@/lib/stream-chat";
import { createRealtimeClientSecret, getRealtimeUrl } from "@/lib/xai";
import { generateAvatarUri } from "@/lib/avatar";
import { addSpeakers, parseTranscript } from "./lib/transcript";

const JOINABLE_STATUSES: string[] = [MeetingStatus.Upcoming, MeetingStatus.Active];

const getOwnedMeeting = async (id: string, userId: string) => {
  const [existingMeeting] = await db
    .select()
    .from(meetings)
    .where(and(eq(meetings.id, id), eq(meetings.userId, userId)));

  if (!existingMeeting) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Meeting not found" });
  }
  return existingMeeting;
};

const getJoinableMeeting = async (id: string, userId: string) => {
  const existingMeeting = await getOwnedMeeting(id, userId);

  if (!JOINABLE_STATUSES.includes(existingMeeting.status)) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "This meeting can no longer be joined" });
  }
  return existingMeeting;
};

const getOwnedAgent = async (id: string, userId: string) => {
  const [existingAgent] = await db
    .select()
    .from(agents)
    .where(and(eq(agents.id, id), eq(agents.userId, userId)));

  if (!existingAgent) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Agent not found" });
  }
  return existingAgent;
};

export const meetingsRouter = createTRPCRouter({
generateChatToken: protectedProcedure
  .input(z.object({ id: z.string() }))
  .mutation(async ({ input, ctx }) => {
    const existingMeeting = await getOwnedMeeting(input.id, ctx.auth.user.id);

    if (existingMeeting.status !== MeetingStatus.Completed) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Chat is available once the meeting is completed" });
    }

    await streamChat.upsertUser({
      id: ctx.auth.user.id,
      name: ctx.auth.user.name,
      role: "user",
    });
    // Created on the server so that only the meeting owner is ever a member.
    await streamChat
      .channel("messaging", existingMeeting.id, {
        created_by_id: ctx.auth.user.id,
        members: [ctx.auth.user.id],
      })
      .create();

    return streamChat.createToken(ctx.auth.user.id, Math.floor(Date.now() / 1000) + 3600);
  }),
generateToken : protectedProcedure
  .input(z.object({ id: z.string() }))
  .mutation(async ({ input, ctx }) => {
  const existingMeeting = await getJoinableMeeting(input.id, ctx.auth.user.id);

  await StreamVideo.upsertUsers([{
    id: ctx.auth.user.id,
    name: ctx.auth.user.name,
    role: "user",
    image:ctx.auth.user.image ?? generateAvatarUri({seed:ctx.auth.user.name,variant:'initials'}),
  }]);

  // The elevated role only applies to this meeting's call, not to every call in the app.
  return StreamVideo.generateCallToken({
    user_id: ctx.auth.user.id,
    role: "admin",
    call_cids: [`default:${existingMeeting.id}`],
    validity_in_seconds: 3600,
  });
}),
startAgentSession: protectedProcedure
  .input(z.object({ id: z.string() }))
  .mutation(async ({ input, ctx }) => {
    const existingMeeting = await getJoinableMeeting(input.id, ctx.auth.user.id);
    const existingAgent = await getOwnedAgent(existingMeeting.agentId, ctx.auth.user.id);

    const clientSecret = await createRealtimeClientSecret().catch((error) => {
      console.error("[startAgentSession] xAI session could not be created:", error);
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "The AI agent could not join. Check the xAI configuration.",
      });
    });

    return {
      realtimeUrl: getRealtimeUrl(),
      clientSecret,
      instructions: existingAgent.instructions,
      agent: {
        id: existingAgent.id,
        name: existingAgent.name,
        token: StreamVideo.generateCallToken({
          user_id: existingAgent.id,
          call_cids: [`default:${existingMeeting.id}`],
          validity_in_seconds: 3600,
        }),
      },
    };
  }),
  cancel: protectedProcedure.input(z.object({ id: z.string() })).mutation(async ({ input, ctx }) => {
    const [cancelledMeeting] = await db
    .update(meetings)
    .set({ status: MeetingStatus.Cancelled })
    .where(
        and(
            eq(meetings.id, input.id),
            eq(meetings.userId, ctx.auth.user.id),
            eq(meetings.status, MeetingStatus.Upcoming)
        )
    )
    .returning();
    if (!cancelledMeeting) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Upcoming meeting not found" });
    }
    return cancelledMeeting;
}),
  remove: protectedProcedure.input(z.object({ id: z.string() })).mutation(async ({ input, ctx }) => {
    const [removedMeeting] = await db
    .delete(meetings)
    .where(
        and(
            eq(meetings.id, input.id),
            eq(meetings.userId, ctx.auth.user.id)
        )
    )
    .returning();
    if (!removedMeeting) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Meeting not found" });
    }
    return removedMeeting;
}),
    update: protectedProcedure.input(meetingsUpdateSchema).mutation(async ({ input, ctx }) => {
        await getOwnedAgent(input.agentId, ctx.auth.user.id);
        const [updatedMeeting] = await db
        .update(meetings)
        .set(input)
        .where(
            and(
                eq(meetings.id, input.id),
                eq(meetings.userId, ctx.auth.user.id)
            )
        )
        .returning();
        if (!updatedMeeting) {
            throw new TRPCError({ code: "NOT_FOUND", message: "Meeting not found" });
        }
        return updatedMeeting;
    }),

  create: premiumProcedure("meetings")
    .input(meetingsInsertSchema)
    .mutation(async ({ input, ctx }) => {
      const existingAgent = await getOwnedAgent(input.agentId, ctx.auth.user.id);

      const [createdMeeting] = await db
        .insert(meetings)
        .values({
          ...input,
          userId: ctx.auth.user.id,
        })
        .returning();
      const call = StreamVideo.video.call("default", createdMeeting.id);
      await call.create({
        data:{
          created_by_id : ctx.auth.user.id,
          custom :{
            meetingId : createdMeeting.id,
            meetingName : createdMeeting.name,
          },
          settings_override :{
            transcription :{
              language : "en",
              mode : "auto-on",
              closed_caption_mode : "auto-on",

            },
            recording:{
              mode : "auto-on",
              quality : "1080p",

            }
          }
        }
      })
      await StreamVideo.upsertUsers([{
        id: existingAgent.id,
        name: existingAgent.name,
        role: "user",
        image:  generateAvatarUri({
          seed:existingAgent.name,
          variant:'botttsNeutral'}),
      }]);

      return createdMeeting;
    }),

  getTranscript: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ input, ctx }) => {
      const existingMeeting = await getOwnedMeeting(input.id, ctx.auth.user.id);

      if (!existingMeeting.transcriptUrl) {
        return [];
      }

      const transcript = await fetch(existingMeeting.transcriptUrl)
        .then((res) => {
          if (!res.ok) throw new Error(`Transcript request failed with status ${res.status}`);
          return res.text();
        })
        .then(parseTranscript)
        .catch((error) => {
          // Stream's signed URLs expire, so an old transcript may no longer be available.
          console.error("[getTranscript]", error);
          return [];
        });

      return addSpeakers(transcript);
    }),

  getOne: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ input, ctx }) => {
      const [existingMeeting] = await db
        .select({
          ...getTableColumns(meetings),
          agent: agents,
          duration : sql<number>`EXTRACT(EPOCH FROM(ended_at - started_at))`.as("duration")
        })
        .from(meetings)
        .innerJoin(agents , eq(meetings.agentId , agents.id))
        .where(
          and(
            eq(meetings.id, input.id),
            eq(meetings.userId, ctx.auth.user.id)
          )
        );

      if (!existingMeeting) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Meeting not found" });
      }

      return existingMeeting;
    }),

  getMany: protectedProcedure
    .input(
      z.object({
        page: z.number().default(1),
        pageSize: z.number().min(1).max(100).default(10),
        search: z.string().nullish(), 
        agentId : z.string().nullish(),
        status : z.enum([
          MeetingStatus.Upcoming,  
          MeetingStatus.Active,
          MeetingStatus.Completed,
          MeetingStatus.Processing,
          MeetingStatus.Cancelled,
        ]).nullish(),
      })
    )
    .query(async ({ ctx, input }) => {
      const { search, page, pageSize , status  , agentId } = input;

      const data = await db
        .select({
          ...getTableColumns(meetings),
          agent: agents,
          duration : sql<number>`EXTRACT(EPOCH FROM(ended_at - started_at))`.as("duration")
        })
        .from(meetings)
        .innerJoin(agents , eq(meetings.agentId , agents.id))
        .where(
          and(
            eq(meetings.userId, ctx.auth.user.id),
        search ? ilike(meetings.name, `%${search}%`) : undefined,
        status ? eq(meetings.status, status) : undefined,
        agentId ? eq(meetings.agentId, agentId) : undefined,))
        
        .orderBy(desc(meetings.createdAt), desc(meetings.name))
        .limit(pageSize)
        .offset((page - 1) * pageSize);

      const total = await db
        .select({ count: count() })
        .from(meetings)
        .innerJoin(agents , eq(meetings.agentId , agents.id))
        .where(and(
          eq(meetings.userId, ctx.auth.user.id),
          search ? ilike(meetings.name, `%${search}%`) : undefined,
          status ? eq(meetings.status, status) : undefined,
          agentId ? eq(meetings.agentId, agentId) : undefined,
         

        ));

      const totalPages = Math.ceil(total[0].count / pageSize);

      return {
        items: data,
        total: total[0].count,
        totalPages,
      };
    }),

});
