import type { Connection } from "oracledb";
import type { SystemFlag } from "../db/issueFlags";
import {
  findEarlierReportWithPhoto,
  findPhotoToCheck,
  type PhotoToCheck,
} from "../db/issuePhotos";
import {
  checkLocation,
  type LocationCheckConfig,
} from "../domain/locationCheck";
import { raiseSystemFlag } from "../issues/systemFlags";
import type { JobHandlers } from "./runJobs";

interface NewFlag {
  type: SystemFlag;
  reason: string;
  relatedIssueId?: number;
}

type PhotoCheck = (
  photo: PhotoToCheck,
  connection: Connection,
) => Promise<NewFlag[]>;

export function reportChecks(config: LocationCheckConfig): JobHandlers {
  return {
    LOCATION_CHECK: photoJob(async (photo) =>
      checkLocation(photo.selected, photo.device, photo.accuracyM, config),
    ),
    PHOTO_HASH_CHECK: photoJob(findReusedPhoto),
    AI_CHECK: photoJob(waitForAiService),
  };
}

function photoJob(check: PhotoCheck): JobHandlers[keyof JobHandlers] {
  return async (connection, photoId) => {
    const photo = await findPhotoToCheck(connection, photoId);
    if (!photo) {
      throw new Error("The photo does not exist");
    }
    const raised: SystemFlag[] = [];
    for (const flag of await check(photo, connection)) {
      const { type, reason, relatedIssueId } = flag;
      if (
        await raiseSystemFlag(
          connection,
          photo.issueId,
          type,
          reason,
          relatedIssueId,
        )
      ) {
        raised.push(type);
      }
    }
    return raised.length > 0 ? `raised ${raised.join(", ")}` : "no new flags";
  };
}

const findReusedPhoto: PhotoCheck = async (photo, connection) => {
  const earlier = await findEarlierReportWithPhoto(connection, photo);
  if (earlier === undefined) {
    return [];
  }
  return [
    {
      type: "PHOTO_REUSED",
      reason: `Exactly the same photo as in issue ${earlier}`,
      relatedIssueId: earlier,
    },
  ];
};

// There is no AI service yet. The flag shows that nobody has checked the photo.
const waitForAiService: PhotoCheck = async () => [
  {
    type: "VALIDATION_PENDING",
    reason: "The photo has not been checked yet",
  },
];
