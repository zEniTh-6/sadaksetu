import type { Connection } from "oracledb";
import { AiRefused, type AiClient, type SpeechText } from "../ai/AiClient";
import { lockIssue } from "../db/issues";
import { readRecording, saveWrittenText } from "../db/recordings";
import { MAX_DESCRIPTION } from "../issues/reportForm";
import { tellAdmins } from "./aiChecks";
import type { JobHandlers } from "./runJobs";

// For the reports that were sent without a text. Nothing that a person wrote is
// replaced, and nothing else of the report changes.
export function writeOutRecordings(client: AiClient): JobHandlers {
  return {
    WRITE_OUT: {
      ask: async (issueId) => {
        const recording = await readRecording(issueId);
        if (!recording || recording.language === "OTHER") {
          return async () => "not needed";
        }
        const answer = await writeOut(
          client,
          recording.content,
          recording.language,
        );
        return async (connection: Connection) => {
          const issue = await lockIssue(connection, issueId);
          if (issue?.voice?.textState !== "WAITING") {
            return "not needed anymore";
          }
          const text = answer?.text?.slice(0, MAX_DESCRIPTION) ?? null;
          await saveWrittenText(connection, issueId, text, answer?.model);
          return text ? "written out" : "not understood";
        };
      },
      onFailed: tellAdmins,
    },
  };
}

// Trying a recording again that the service cannot read makes no sense.
async function writeOut(
  client: AiClient,
  ...recording: Parameters<AiClient["writeOut"]>
): Promise<SpeechText | undefined> {
  try {
    return await client.writeOut(...recording);
  } catch (error) {
    if (error instanceof AiRefused) {
      return undefined;
    }
    throw error;
  }
}
