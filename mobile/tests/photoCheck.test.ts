import { findIssue, type Issue } from "../src/api/issues";
import { followPhotoCheck } from "../src/report/photoCheck";

jest.mock("../src/api/issues", () => ({ findIssue: jest.fn() }));

const answer = jest.mocked(findIssue);
const onChange = jest.fn();
const pending = { isPhotoBeingChecked: true, photoDoubt: null } as Issue;
const fine = { isPhotoBeingChecked: false, photoDoubt: null } as Issue;
const doubted = {
  isPhotoBeingChecked: false,
  photoDoubt: { reason: "PERSON", isConfirmed: false },
} as Issue;

beforeEach(() => {
  jest.useFakeTimers();
  jest.resetAllMocks();
});
afterEach(() => jest.useRealTimers());

const seconds = (count: number) => jest.advanceTimersByTimeAsync(count * 1000);

test.each([
  ["doubted", doubted],
  ["fine", fine],
])("ends as soon as the photo is found to be %s", async (_name, result) => {
  answer.mockResolvedValueOnce(pending).mockResolvedValue(result);

  followPhotoCheck("12", onChange);
  await seconds(1);
  expect(onChange).toHaveBeenLastCalledWith({
    isChecking: true,
    issue: pending,
  });
  await seconds(20);

  expect(onChange).toHaveBeenLastCalledWith({
    isChecking: false,
    issue: result,
  });
  expect(answer).toHaveBeenCalledTimes(2);
});

test("stops waiting after 10 seconds when the check is slow or off", async () => {
  answer.mockResolvedValue(pending);

  followPhotoCheck("12", onChange);
  await seconds(9);
  expect(onChange).toHaveBeenLastCalledWith({
    isChecking: true,
    issue: pending,
  });
  await seconds(1);

  expect(onChange).toHaveBeenLastCalledWith({
    isChecking: false,
    issue: pending,
  });
  const asked = answer.mock.calls.length;
  await seconds(30);
  expect(answer).toHaveBeenCalledTimes(asked);
});

test("a request without an answer does not keep the person waiting", async () => {
  answer.mockReturnValue(new Promise(() => {}));

  followPhotoCheck("12", onChange);
  await seconds(10);

  expect(onChange).toHaveBeenLastCalledWith({ isChecking: false });
});

test("a lost connection is tried again", async () => {
  answer.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(doubted);

  followPhotoCheck("12", onChange);
  await seconds(2);

  expect(onChange).toHaveBeenLastCalledWith({
    isChecking: false,
    issue: doubted,
  });
});

test("nothing happens after the person has left the screen", async () => {
  answer.mockResolvedValue(pending);
  const stop = followPhotoCheck("12", onChange);
  await seconds(1);
  const changes = onChange.mock.calls.length;

  stop();
  await seconds(30);

  expect(onChange).toHaveBeenCalledTimes(changes);
  expect(answer).toHaveBeenCalledTimes(1);
});
