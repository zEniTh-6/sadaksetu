"use client";

import { useEffect, useState } from "react";
import { getPhoto } from "@/lib/api";
import { messages } from "@/messages";
import { Button } from "./Button";
import { Icon } from "./Icon";
import styles from "./IssueImage.module.css";

interface Props {
  // From the API, such as /issues/1/photo.
  path: string;
  description: string;
  size: "thumbnail" | "large";
}

interface Loaded {
  path: string;
  // Missing if the photo could not be loaded.
  url?: string;
}

// The API needs the access token for a photo, and an <img> cannot send it.
export function IssueImage({ path, description, size }: Props) {
  const [loaded, setLoaded] = useState<Loaded>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let url: string | undefined;
    let isCurrent = true;
    getPhoto(path).then(
      (photo) => {
        if (isCurrent) {
          url = URL.createObjectURL(photo);
          setLoaded({ path, url });
        }
      },
      () => isCurrent && setLoaded({ path }),
    );
    return () => {
      isCurrent = false;
      if (url) {
        URL.revokeObjectURL(url);
      }
    };
  }, [path, attempt]);

  const current = loaded?.path === path ? loaded : undefined;
  if (current?.url) {
    return (
      <span className={styles[size]}>
        {/* A local copy, so there is nothing for next/image to optimise. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={current.url} alt={description} className={styles.image} />
      </span>
    );
  }
  if (!current) {
    return (
      <span
        className={styles[size]}
        role={size === "large" ? "status" : undefined}
      >
        <Icon name="image" />
        {size === "large" && messages.photo.loading}
      </span>
    );
  }
  return (
    <span className={styles[size]} title={messages.photo.failed}>
      <Icon name="error" />
      {size === "large" && (
        <>
          {messages.photo.failed}
          <Button
            label={messages.common.retry}
            kind="secondary"
            onClick={() => {
              setLoaded(undefined);
              setAttempt(attempt + 1);
            }}
          />
        </>
      )}
    </span>
  );
}
