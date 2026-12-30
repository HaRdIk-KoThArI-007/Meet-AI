import { inngest } from "@/inngest/client";
import { eq } from "drizzle-orm";
import { meetings } from "@/db/schema";
import { db } from "@/db";
import { createAgent , openai , TextMessage} from "@inngest/agent-kit";
import { GEMINI_CHAT_BASE_URL, GEMINI_CHAT_MODEL } from "@/lib/gemini";
import { addSpeakers, parseTranscript } from "@/modules/meetings/server/lib/transcript";

const summarizer = createAgent({
  name : "summarizer",
  system :`You are an expert summarizer. You write readable, concise, simple content. You are given a transcript of a meeting and you need to summarize it.

  Use the following markdown structure for every output:
  
  ### Overview
  Provide a detailed, engaging summary of the session's content. Focus on major features, user workflows, and any key takeaways. Write in a narrative style, using full sentences. Highlight unique or powerful aspects of the product, platform, or discussion.
  
  ### Notes
  Break down key content into thematic sections with timestamp ranges. Each section should summarize key points, actions, or demos in bullet format.
  
  Example:
  #### Section Name
  - Main point or demo shown here
  - Another key insight or interaction
  - Follow-up tool or explanation provided
  
  #### Next Section
  - Feature X automatically does Y
  - Mention of integration with Z
  `.trim(),
  // "openai" is only the wire format here: requests go to Gemini's compatible endpoint.
  model : openai({model : GEMINI_CHAT_MODEL , apiKey : process.env.GEMINI_API_KEY , baseUrl : GEMINI_CHAT_BASE_URL}),
})
export const meetingProcessing = inngest.createFunction(
  {id : "meeting/processing"},
  {event : "meetings/processing"},
  async({event , step}) => {
      const response = await step.run("fetch-transcript", async() => {
        const res = await fetch(event.data.transcriptUrl);
        if(!res.ok){
          throw new Error(`Transcript request failed with status ${res.status}`);
        }
        return res.text();
      });
      const transcript = await step.run("parse-transcript", async() => {
        return parseTranscript(response);
      });
      const transcriptWithSpeaker = await step.run("add-speakers", async() => {
        const items = await addSpeakers(transcript);
        // Avatars are only needed in the UI and would waste prompt tokens.
        return items.map(({user , ...item})=>({...item , user:{name : user.name}}));
      });
      const {output} = await summarizer.run(
        "Summarize the following transcript: " + 
        JSON.stringify(transcriptWithSpeaker)
      )

      await step.run("update-meeting", async() => {
        await db 
        .update(meetings)
        .set({
          summary : (output[0] as TextMessage).content as string,
          status : "completed",
        })
        .where(eq(meetings.id, event.data.meetingId))

      })

      
      

  }
  
)