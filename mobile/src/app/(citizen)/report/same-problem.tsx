import { spacing } from "@sadaksetu/tokens";
import { Redirect, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { ApiError, messageOf } from "../../../api/client";
import {
  findNearbyIssues,
  sendReport,
  supportIssue,
  type NearbyIssue,
} from "../../../api/issues";
import {
  AppText,
  Button,
  Card,
  EmptyState,
  IssueImage,
  MapPicker,
  Message,
  Screen,
  ScreenHeader,
  StatusPill,
  StepProgress,
} from "../../../components";
import { formatDay } from "../../../lib/dates";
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
  const { latitude, longitude } = report.pin;
  const load = useCallback(
    () => findNearbyIssues({ latitude, longitude }),
    [latitude, longitude],
  );
  const { data: nearby, error, isLoading, reload } = useLoad(load);
  const [busyWith, setBusyWith] = useState<number | "report">();
  const [problem, setProblem] = useState<ReportProblem>();

  async function submit() {
    setBusyWith("report");
    setProblem(undefined);
    try {
      const { id, reference } = await sendReport(report);
      router.dismissTo({
        pathname: "/report-sent",
        params: { id: String(id), reference },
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
      await supportIssue(issue.id);
      router.dismissTo("/report-sent");
    } catch (failure) {
      setBusyWith(undefined);
      const status = failure instanceof ApiError ? failure.status : undefined;
      if (status === 409) {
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
          : "Your photo, the place and your description go to SMKC. An Officer will review them."}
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
        onPress={submit}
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
              There is no photo to show yet. The pin is the reported place, the
              dot is yours.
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
