"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { DateField } from "@/components/DateField";
import { Dialog } from "@/components/Dialog";
import { Message } from "@/components/Message";
import { OptionList } from "@/components/OptionList";
import { Pagination } from "@/components/Pagination";
import { ReportMap } from "@/components/ReportMap";
import { SectionTitle } from "@/components/SectionTitle";
import { SelectField } from "@/components/SelectField";
import { TextField } from "@/components/TextField";
import { Timeline } from "@/components/Timeline";
import { DEFAULT_MAP_TILES } from "@/lib/mapTiles";
import styles from "./page.module.css";

const REASONS = { unclear: "The photo is not clear enough", other: "Other" };

export function FormSample() {
  const [text, setText] = useState("");
  const [reason, setReason] = useState<keyof typeof REASONS | "">("");
  const [day, setDay] = useState("2027-01-28");
  const [option, setOption] = useState<number | null>(1);
  const [page, setPage] = useState(1);
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <SectionTitle title="Forms, messages and map" />
      <div className={styles.columns}>
        <Card>
          <div className={styles.stack}>
            <TextField
              label="Mobile number"
              hint="10 digits, without +91"
              value={text}
              onChange={setText}
            />
            <TextField
              label="Reason"
              error="Give a reason"
              multiline
              value={text}
              onChange={setText}
            />
            <SelectField
              label="Reason"
              placeholder="Choose a reason"
              options={REASONS}
              value={reason}
              onChange={setReason}
            />
            <DateField
              label="Deadline"
              hint="Default: 28 Jan 2027"
              value={day}
              onChange={setDay}
            />
            <OptionList
              label="Which report shows the same pothole?"
              options={[
                { id: 1, content: "SMKC-000012, 11 m away" },
                { id: 2, content: "SMKC-000019, 44 m away" },
              ]}
              selected={option}
              onSelect={setOption}
            />
          </div>
        </Card>
        <Card>
          <div className={styles.stack}>
            <Message
              title="This was not saved"
              message="Another officer may have changed this report."
              actionLabel="Load the report again"
            />
            <Message kind="info" icon="checkCircle" title="Report accepted" />
            <Timeline
              steps={[
                { title: "Reported", time: "4 Jan 2027, 10:15 am" },
                { title: "Acknowledged", time: "5 Jan 2027, 9:00 am" },
              ]}
            />
            <Pagination
              page={page}
              pageSize={20}
              total={41}
              onChange={setPage}
            />
            <Button label="Open a dialog" onClick={() => setIsOpen(true)} />
          </div>
        </Card>
        <Card>
          <ReportMap
            pin={{ latitude: 16.8524, longitude: 74.5815 }}
            device={{ latitude: 16.8528, longitude: 74.5818, accuracyM: 35 }}
            distanceM={55}
            tiles={DEFAULT_MAP_TILES}
          />
        </Card>
      </div>
      {isOpen && (
        <Dialog
          title="Reject this report"
          note="The citizen will read this."
          submitLabel="Reject"
          danger
          busy={false}
          onSubmit={() => setIsOpen(false)}
          onClose={() => setIsOpen(false)}
        >
          <TextField label="Details" value={text} onChange={setText} />
        </Dialog>
      )}
    </>
  );
}
