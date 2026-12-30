import "server-only";
import { count, eq } from "drizzle-orm";
import { db } from "@/db";
import { agents, meetings } from "@/db/schema";

export const getUsage = async (userId: string) => {
  const [userMeetings] = await db
    .select({ count: count(meetings.id) })
    .from(meetings)
    .where(eq(meetings.userId, userId));

  const [userAgents] = await db
    .select({ count: count(agents.id) })
    .from(agents)
    .where(eq(agents.userId, userId));

  return {
    meetingCount: userMeetings.count,
    agentCount: userAgents.count,
  };
};
