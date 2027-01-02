"use client";

import { useCallback, useState } from "react";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { IssueImage } from "@/components/IssueImage";
import { Message } from "@/components/Message";
import { ReportMap } from "@/components/ReportMap";
import { SectionTitle } from "@/components/SectionTitle";
import { getReview, type ReviewIssue } from "@/lib/issues";
import type { MapTiles } from "@/lib/mapTiles";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import { PhotoPublishing } from "../../PhotoPublishing";
import { Questions } from "../../Questions";
import { SiteChecks } from "../../SiteChecks";
import { AddedLater } from "./AddedLater";
import { DuplicateList } from "./DuplicateList";
import { EarlierRepair } from "./EarlierRepair";
import { FlagList } from "./FlagList";
import { History } from "./History";
import { PhotoCheck } from "./PhotoCheck";
import { ReportDetails } from "./ReportDetails";
import styles from "./ReportReview.module.css";
import { ReviewActions } from "./ReviewActions";

const { report } = messages;

export function ReportReview({
  id,
  mapTiles,
}: {
  id: number;
  mapTiles: MapTiles;
}) {
  const load = useCallback(() => getReview(id), [id]);
  const { data: issue, error, reload, refresh, setData } = useLoad(load);
  const [done, setDone] = useState<string>();

  if (error) {
    return (
      <EmptyState
        kind="error"
        title={report.failed}
        message={error}
        actionLabel={messages.common.retry}
        onAction={reload}
      />
    );
  }
  if (!issue) {
    return <EmptyState kind="loading" title={messages.common.loading} />;
  }

  const actions = {
    issue,
    onDone: (updated: ReviewIssue, text: string) => {
      setData(updated);
      setDone(text);
    },
    onReload: () => {
      setDone(undefined);
      reload();
    },
  };
  return (
    <div className={styles.columns}>
      <div className={styles.review}>
        {done && <Message kind="info" icon="checkCircle" title={done} />}
        <ReviewActions {...actions} />
        <FlagList {...actions} />
        <ReportDetails issue={issue} />
      </div>
      <div className={styles.evidence}>
        <Card>
          <div className={styles.section}>
            <SectionTitle title={report.photo} />
            <IssueImage
              path={issue.photoUrl}
              description={report.photoAlt(issue.reference)}
              size="large"
            />
            <PhotoPublishing
              issueId={issue.id}
              photo={issue.photo}
              canPublish={issue.closure === null}
              onDone={(text) => {
                setDone(text);
                refresh();
              }}
            />
          </div>
        </Card>
        <Card>
          <div className={styles.section}>
            <SectionTitle title={report.location} />
            <ReportMap
              pin={issue}
              device={devicePlace(issue.photo)}
              distanceM={issue.deviceDistanceM}
              tiles={mapTiles}
            />
          </div>
        </Card>
        <AddedLater details={issue.rejectionDetails} />
        <SiteChecks checks={issue.siteChecks} />
        <Questions questions={issue.infoRequests} />
        <PhotoCheck issue={issue} />
        {issue.recurrence && (
          <EarlierRepair {...actions} recurrence={issue.recurrence} />
        )}
        <DuplicateList
          title={report.duplicates}
          note={report.duplicatesNote}
          empty={report.noDuplicates}
          issues={issue.possibleDuplicates}
        />
        {issue.otherNearby.length > 0 && (
          <DuplicateList
            title={report.otherNearby}
            note={report.otherNearbyNote}
            issues={issue.otherNearby}
          />
        )}
        <History issue={issue} />
      </div>
    </div>
  );
}

function devicePlace({ latitude, longitude, accuracyM }: ReviewIssue["photo"]) {
  return latitude === null || longitude === null
    ? null
    : { latitude, longitude, accuracyM };
}
