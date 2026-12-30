import "server-only";
import { inArray } from "drizzle-orm";
import JSONL from "jsonl-parse-stringify";
import { db } from "@/db";
import { agents, user } from "@/db/schema";
import { generateAvatarUri } from "@/lib/avatar";
import { StreamTranscriptItem } from "../../types";

export const parseTranscript = (text: string) =>
  JSONL.parse<StreamTranscriptItem>(text);

/** Attaches the matching user or agent to every transcript line. */
export const addSpeakers = async (transcript: StreamTranscriptItem[]) => {
  const speakerIds = [...new Set(transcript.map((item) => item.speaker_id))];

  if (speakerIds.length === 0) {
    return [];
  }

  const userSpeakers = await db
    .select({ id: user.id, name: user.name, image: user.image })
    .from(user)
    .where(inArray(user.id, speakerIds));

  const agentSpeakers = await db
    .select({ id: agents.id, name: agents.name })
    .from(agents)
    .where(inArray(agents.id, speakerIds));

  const speakers = new Map<string, { name: string; image: string }>();

  for (const speaker of userSpeakers) {
    speakers.set(speaker.id, {
      name: speaker.name,
      image: speaker.image ?? generateAvatarUri({ seed: speaker.name, variant: "initials" }),
    });
  }
  for (const speaker of agentSpeakers) {
    speakers.set(speaker.id, {
      name: speaker.name,
      image: generateAvatarUri({ seed: speaker.name, variant: "botttsNeutral" }),
    });
  }

  const unknown = {
    name: "Unknown",
    image: generateAvatarUri({ seed: "Unknown", variant: "initials" }),
  };

  return transcript.map((item) => ({
    ...item,
    user: speakers.get(item.speaker_id) ?? unknown,
  }));
};
