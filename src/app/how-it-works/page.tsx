import type { Metadata } from "next";
import { HowItWorksPage } from "@/components/landing/HowItWorksPage";

const title = "How owlrnd works: exam-ready, in fewer exams";
const description =
  "How owlrnd finds the gaps, teaches what's missing, builds each short exam from the last result and stops when every topic is mastered, and the research behind it.";
const image = { url: "/brand/owlrnd-og-how-it-works-1200x630.png", width: 1200, height: 630, alt: "owlrnd: exam-ready, in fewer exams" };

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, type: "website", siteName: "owlrnd", images: [image] },
  twitter: { card: "summary_large_image", title, description, images: [image.url] },
};

export default function Page() {
  return <HowItWorksPage />;
}
