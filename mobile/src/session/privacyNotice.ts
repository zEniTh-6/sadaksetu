// Also listed in backend/src/auth/accountFields.ts. Change both when the text
// changes in a way that people have to agree to again.
export const PRIVACY_NOTICE_VERSION = "2027-01";

export const PRIVACY_NOTICE: { title: string; paragraphs: string[] }[] = [
  {
    title: "What we collect",
    paragraphs: [
      "Your name and mobile number, when you create an account.",
      "For each report: the photo, the time it was taken, your description and the place of the pin.",
      "If you allow it, the location of your phone while you make a report. You can report without it.",
    ],
  },
  {
    title: "Why we collect it",
    paragraphs: [
      "The photo and the place show SMKC what to repair and where.",
      "The phone location helps an Officer to see whether the pin is in the right place.",
      "Your mobile number is your sign-in. SMKC staff who review your report can see it, together with your name.",
    ],
  },
  {
    title: "Who can see it",
    paragraphs: [
      "Other citizens never see your name or number. For an open report they see a small photo, how far away it is, its status and its date.",
      "The map pictures come from another server. It sees which part of the map you look at and your internet address, but not your report.",
    ],
  },
  {
    title: "How long we keep it",
    paragraphs: [
      "Your account and reports are kept as part of the city's repair records. Nothing is deleted automatically at the moment. SMKC will set a fixed period before the app is used by the public, and will tell you here.",
    ],
  },
  {
    title: "Terms",
    paragraphs: [
      "Report only real road problems in the city, with a photo that you took yourself.",
      "Stay out of the traffic when you take a photo, and avoid faces and number plates.",
      "An SMKC Officer decides about each report, and tells you the reason if it is not accepted.",
    ],
  },
];
