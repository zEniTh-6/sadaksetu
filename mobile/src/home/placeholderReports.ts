import type { ComponentProps } from "react";
import type { PhotoCard } from "../components";

type Report = Omit<ComponentProps<typeof PhotoCard>, "actions"> & {
  supportCount?: number;
};

// Sample data until the public feed exists. The backend has no wards yet.
export const placeholderReports: Report[] = [
  {
    status: "IN_PROGRESS",
    age: "Open 6 days",
    photos: [
      {
        source: require("../../assets/placeholder/pothole-bus-stop.jpg"),
        description: "Large pothole beside a kerb on a busy road",
        label: "location",
      },
    ],
    title: "Pothole near Vishrambag bus stop",
    place: "Ward 12 · 350 m away",
    reference: "Ref #SMKC-8492",
    update: {
      icon: "accountBalance",
      heading: "SMKC MUNICIPAL UPDATE",
      text: "Repair started. Cold-mix patch team deployed on VIP Road. Last update today.",
    },
    supportCount: 23,
  },
  {
    status: "ACKNOWLEDGED",
    age: "Open 2 days",
    photos: [
      {
        source: require("../../assets/placeholder/fissure-drain.jpg"),
        description: "Long crack with standing water across a market road",
        label: "location",
      },
    ],
    title: "Deep fissure after monsoon drain leak",
    place: "Ward 7, Ganpati Peth · 620 m away",
    reference: "Ref #SMKC-8510",
    update: {
      icon: "accountBalance",
      heading: "SMKC MUNICIPAL UPDATE",
      text: "Inspected by Junior Engineer. Scheduled for asphalt patch work in 48 hours.",
    },
    supportCount: 14,
  },
  {
    status: "RESOLVED",
    age: "Resolved yesterday",
    photos: [
      {
        source: require("../../assets/placeholder/manhole-before.jpg"),
        description: "Broken manhole frame before the repair",
        label: "before",
      },
      {
        source: require("../../assets/placeholder/manhole-after.jpg"),
        description: "Level manhole cover after the repair",
        label: "after",
      },
    ],
    title: "Sunken manhole frame level restored",
    place: "Ward 12 · 410 m away",
    reference: "Ref #SMKC-8319",
    update: {
      icon: "verified",
      heading: "PUBLIC WORKS SIGN-OFF",
      text: "Verified by SMKC Officer",
    },
  },
];
