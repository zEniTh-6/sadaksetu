import { findIssue, type Issue } from "../api/issues";

const LONGEST_WAIT_MS = 10_000;
const PAUSE_MS = 1500;

export interface PhotoCheck {
  isChecking: boolean;
  issue?: Issue;
}

// Follows the check of a photo that was just sent. The check can take longer,
// or not run at all, so nobody waits for it long. Returns how to stop.
export function followPhotoCheck(
  id: string,
  onChange: (check: PhotoCheck) => void,
): () => void {
  let isOver = false;
  let issue: Issue | undefined;
  let pause: ReturnType<typeof setTimeout> | undefined;
  const latest = setTimeout(finish, LONGEST_WAIT_MS);

  function stop() {
    isOver = true;
    clearTimeout(latest);
    clearTimeout(pause);
  }

  function finish() {
    stop();
    onChange({ isChecking: false, issue });
  }

  async function look() {
    const found = await findIssue(id).catch(() => undefined);
    if (isOver) {
      return;
    }
    issue = found ?? issue;
    if (found && !found.isPhotoBeingChecked) {
      finish();
    } else {
      onChange({ isChecking: true, issue });
      pause = setTimeout(look, PAUSE_MS);
    }
  }

  onChange({ isChecking: true });
  void look();
  return stop;
}
