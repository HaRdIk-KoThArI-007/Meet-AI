import "server-only";
import { and, eq } from "drizzle-orm";
import type { ChatCompletionMessageParam } from "openai/resources/index.mjs";
import { db } from "@/db";
import { agents, meetings } from "@/db/schema";
import { generateAvatarUri } from "@/lib/avatar";
import { streamChat } from "@/lib/stream-chat";
import { GEMINI_CHAT_MODEL, getGeminiClient } from "@/lib/gemini";

const HISTORY_LIMIT = 5;

interface ChatMessageEvent {
  messageId: string;
  userId: string;
  channelId: string;
  text: string;
}

const buildInstructions = (summary: string | null, agentInstructions: string) =>
  `
You are an AI assistant helping the user revisit a recently completed meeting.
Below is a summary of the meeting, generated from the transcript:

${summary ?? "No summary is available."}

The following are your original instructions from the live meeting assistant. Please continue to follow these behavioral guidelines as you assist the user:

${agentInstructions}

The user may ask questions about the meeting, request clarifications, or ask for follow-up actions.
Always base your responses on the meeting summary above.

You also have access to the recent conversation history between you and the user. Use the context of previous messages to provide relevant, coherent, and helpful responses. If the user's question refers to something discussed earlier, make sure to take that into account and maintain continuity in the conversation.

If the summary does not contain enough information to answer a question, politely let the user know.

Be concise, helpful, and focus on providing accurate information from the meeting and the ongoing conversation.
`.trim();

const messageExists = async (id: string) => {
  try {
    await streamChat.getMessage(id);
    return true;
  } catch (error) {
    if ((error as { status?: number }).status === 404) {
      return false;
    }
    throw error;
  }
};

/** Answers a post-meeting chat message as the meeting's agent. */
export const replyToChatMessage = async ({ messageId, userId, channelId, text }: ChatMessageEvent) => {
  // Matching on the owner also ignores the agent's own messages, which would otherwise loop.
  const [existing] = await db
    .select({ meeting: meetings, agent: agents })
    .from(meetings)
    .innerJoin(agents, eq(meetings.agentId, agents.id))
    .where(
      and(
        eq(meetings.id, channelId),
        eq(meetings.userId, userId),
        eq(meetings.status, "completed"),
      ),
    );

  if (!existing) {
    return "ignored" as const;
  }

  // A stable id means a redelivered webhook can never produce a second answer.
  const replyId = `reply-${messageId}`;
  if (await messageExists(replyId)) {
    return "duplicate" as const;
  }

  const { meeting, agent } = existing;
  const channel = streamChat.channel("messaging", channelId);
  const { messages } = await channel.query({ messages: { limit: HISTORY_LIMIT + 1 } });

  const history = messages
    .filter((message) => message.id !== messageId && message.text?.trim())
    .slice(-HISTORY_LIMIT)
    .map<ChatCompletionMessageParam>((message) => ({
      role: message.user?.id === agent.id ? "assistant" : "user",
      content: message.text ?? "",
    }));

  const response = await getGeminiClient().chat.completions.create({
    model: GEMINI_CHAT_MODEL,
    messages: [
      { role: "system", content: buildInstructions(meeting.summary, agent.instructions) },
      ...history,
      { role: "user", content: text },
    ],
  });

  const answer = response.choices[0]?.message.content;
  if (!answer) {
    throw new Error("Gemini returned an empty response");
  }

  const user = {
    id: agent.id,
    name: agent.name,
    image: generateAvatarUri({ seed: agent.name, variant: "botttsNeutral" }),
  };
  await streamChat.upsertUser(user);
  await channel.sendMessage({ id: replyId, text: answer, user });

  return "sent" as const;
};
