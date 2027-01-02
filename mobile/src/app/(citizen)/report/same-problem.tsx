import { spacing } from "@sadaksetu/tokens";
import { Redirect, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { ApiError, messageOf } from "../../../api/client";
import type { NearbyIssue } from "../../../api/issues";
import { findSameProblem } from "../../../offline/refresh";
import { deleteItem, findItem, submit } from "../../../offline/queue";
import {
  AppText,
  Button,
  Card,
  EmptyState,
  IssueImage,
  MapPicker,
  Message,
  OfflineBanner,
  Screen,
  ScreenHeader,
  StatusPill,
  StepProgress,
} from "../../../components";
import { formatDay } from "../../../lib/dates";
import { useIsOpen } from "../../../lib/useIsOpen";
import { useLoad } from "../../../lib/useLoad";
import {
  isReady,
  type Coordinates,
  type ReadyReport,
} from "../../../report/draft";
import {
  explainReportError,
  type ReportProblem,
} from "../../../report/problems";
import { useReportDraft } from "../../../report/ReportDraftProvider";

export default function SameProblemStep() {
  const { draft } = useReportDraft();
  return isReady(draft) ? (
    <SameProblem report={draft} />
  ) : (
    <Redirect href="/report" />
  );
}

function SameProblem({ report }: { report: ReadyReport }) {
  const router = useRouter();
  const { setPhoto } = useReportDraft();
  const isOpen = useIsOpen();
  const { pin, phoneLocation, photo, recording, replaces } = report;
  const { latitude, longitude } = pin;
  const description = report.description.trim();
  const about = description || "Voice message";
  const details = { description, pin, phoneLocation };
  const load = useCallback(
    () => findSameProblem({ latitude, longitude }),
    [latitude, longitude],
  );
  const { data: found, error, isLoading, reload } = useLoad(load);
  const nearby = found?.data;
  const [busyWith, setBusyWith] = useState<number | "report">();
  const [problem, setProblem] = useState<ReportProblem>();

  async function sendNew() {
    setBusyWith("report");
    setProblem(undefined);
    try {
      const sent = await submit(
        { type: "REPORT", report: details },
        about,
        isOpen,
        [photo],
        recording,
      );
      forgetReplaced();
      if (!isOpen()) {
        return;
      }
      router.dismissTo({
        pathname: "/report-sent",
        params: sent.isSent
          ? { id: String(sent.answer.id), reference: sent.answer.reference }
          : { saved: "report" },
      });
    } catch (failure) {
      setProblem(explainReportError(failure));
      setBusyWith(undefined);
    }
  }

  async function support(issue: NearbyIssue) {
    setBusyWith(issue.id);
    setProblem(undefined);
    try {
      const sent = await submit(
        { type: "SUPPORT", issueId: issue.id, report: details },
        about,
        isOpen,
        [photo],
        recording,
      );
      forgetReplaced();
      if (!isOpen()) {
        return;
      }
      router.dismissTo({
        pathname: "/report-sent",
        params: sent.isSent ? {} : { saved: "support" },
      });
    } catch (failure) {
      setBusyWith(undefined);
      const status = failure instanceof ApiError ? failure.status : undefined;
      const isClosed =
        failure instanceof ApiError && failure.code === "ISSUE_CLOSED";
      if (isClosed) {
        setProblem({
          title: messageOf(failure),
          message:
            "Your photo and description are still here. Send yours as a new report if the problem is still there.",
        });
        reload();
      } else if (status === 409) {
        setProblem({
          title: "This is your own report",
          message:
            "You reported this problem before. Open My reports to see how it is going.",
        });
      } else if (status === 404) {
        setProblem({
          title: "This report was just closed",
          message: "Send yours as a new report if the problem is still there.",
        });
        reload();
      } else {
        setProblem({
          title: "Your answer was not saved",
          message: messageOf(failure),
        });
      }
    }
  }

  function forgetReplaced() {
    const item = findItem(replaces);
    if (item) {
      deleteItem(item);
    }
  }

  function fix(step: "photo" | "location") {
    if (step === "photo") {
      setPhoto(undefined);
    }
    router.dismissTo(step === "photo" ? "/report" : "/report/location");
  }

  if (!nearby && isLoading) {
    return (
      <Step title="Is this the same problem?">
        <EmptyState kind="loading" title="Looking for reports nearby" />
      </Step>
    );
  }
  const hasNearby = nearby !== undefined && nearby.length > 0;
  return (
    <Step title={hasNearby ? "Is this the same problem?" : "Send your report"}>
      <AppText variant="bodyLarge" color="textMuted">
        {hasNearby
          ? "These problems were already reported close to your pin."
          : "Your photo, the place and your description or recording go to SMKC. An Officer will review them."}
      </AppText>
      {!nearby && error !== undefined && (
        <Message
          kind="info"
          title="Reports nearby could not be checked"
          message="You can still send yours. An Officer will compare it with others."
          actionLabel="Check again"
          onAction={reload}
        />
      )}
      {found?.savedAt && (
        <OfflineBanner savedAt={found.savedAt} onRetry={reload} />
      )}
      {nearby?.map((issue) => (
        <Candidate
          key={issue.id}
          issue={issue}
          isBusy={busyWith === issue.id}
          isDisabled={busyWith !== undefined}
          pin={report.pin}
          onSupport={() => support(issue)}
          onOpen={() => router.push(`/my-reports/${issue.id}`)}
        />
      ))}
      {problem && (
        <Message
          title={problem.title}
          message={problem.message}
          actionLabel={problem.fixAt?.label}
          onAction={() => problem.fixAt && fix(problem.fixAt.step)}
        />
      )}
      <Button
        size="large"
        label={
          hasNearby
            ? "No, mine is different, submit new report"
            : "Submit new report"
        }
        loading={busyWith === "report"}
        disabled={busyWith !== undefined}
        onPress={sendNew}
      />
    </Step>
  );
}

function Step({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Screen header={<ScreenHeader title={title} />}>
      <View style={styles.content}>
        <StepProgress step={4} of={4} title="Check" />
        {children}
      </View>
    </Screen>
  );
}

function Candidate({
  issue,
  isBusy,
  isDisabled,
  pin,
  onSupport,
  onOpen,
}: {
  issue: NearbyIssue;
  // Where the new report would be.
  pin: Coordinates;
  isBusy: boolean;
  isDisabled: boolean;
  onSupport: () => void;
  onOpen: () => void;
}) {
  const { latitude, longitude } = issue;
  const place = useMemo(() => ({ latitude, longitude }), [latitude, longitude]);
  return (
    <Card>
      <View style={styles.candidate}>
        {issue.photoUrl ? (
          <IssueImage
            path={issue.photoUrl}
            isPublic={!issue.isOwn}
            description="Photo of the problem that was reported"
            height={176}
          />
        ) : (
          <>
            <View style={styles.map}>
              <MapPicker pin={place} ownPin={pin} />
            </View>
            <AppText variant="meta" color="textMuted">
              No photo can be shown now. The pin is the reported place, the dot
              is yours.
            </AppText>
          </>
        )}
        {issue.isOwn && (
          <AppText variant="labelStrong" color="textDark">
            You already reported this
          </AppText>
        )}
        <View style={styles.facts}>
          <StatusPill status={issue.status} />
          <AppText variant="labelStrong" color="textDark">
            {`${issue.distanceM} m away`}
          </AppText>
        </View>
        <AppText variant="meta" color="textMuted">
          {`Reported: ${formatDay(issue.createdAt)}`}
        </AppText>
        {issue.isOwn ? (
          <Button
            kind="positive"
            icon="assignment"
            label="Open my report"
            disabled={isDisabled}
            onPress={onOpen}
          />
        ) : (
          <Button
            kind="positive"
            icon="howToReg"
            label="Yes, I face this too"
            loading={isBusy}
            disabled={isDisabled}
            onPress={onSupport}
          />
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingHorizontal: spacing.md },
  candidate: { gap: spacing.xs },
  map: { height: 220 },
  facts: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
});
