import type { Metadata } from "next";
import {
  PiEnvelopeSimpleDuotone,
  PiFileArrowUpDuotone,
  PiMagnifyingGlassDuotone,
  PiUsersThreeDuotone,
} from "react-icons/pi";
import Announce from "../components/Announce";
import Footer from "../components/Footer";
import Nav from "../components/Nav";
import ScrollFade from "../components/ScrollFade";
import RequirementForm from "./RequirementForm";
import "./requirement.css";

const steps = [
  {
    icon: PiFileArrowUpDuotone,
    title: "Share your JD",
    body: "Upload a file or paste the text.",
  },
  {
    icon: PiMagnifyingGlassDuotone,
    title: "We review",
    body: "A specialist confirms the details with you.",
  },
  {
    icon: PiUsersThreeDuotone,
    title: "Get your shortlist",
    body: "Vetted, interview-ready profiles.",
  },
];

const email = "contact@auxgens.net";

export const metadata: Metadata = {
  title: "Submit a Job Requirement | Auxgens",
  description:
    "Upload your job description as a PDF or Word document and the Auxgens talent team will respond within one business day with a shortlist plan.",
};

export default function SubmitRequirementPage() {
  return (
    <>
      <Nav />
      <Announce />
      <main className="jr-page">
        <section className="jr-hero" aria-labelledby="jr-hero-title">
          <div className="jr-hero-grid" aria-hidden="true" />
          <div className="wrap jr-hero-inner">
            <h1 id="jr-hero-title" className="anim">
              Hand us the brief. <em>We&rsquo;ll find the talent.</em>
            </h1>
            <p className="jr-hero-intro anim d2">
              Upload your job requirement and our team will match it with
              engineers, analysts and specialists who are ready to deliver &mdash;
              across cybersecurity, GRC, AI and application development.
            </p>
          </div>
        </section>

        <section className="jr-stage">
          <div className="wrap">
            <div className="jr-shell anim">
              <aside className="jr-aside" aria-label="How it works">
                <div className="jr-aside-block">
                  <p className="jr-aside-eyebrow">How it works</p>
                  <ol className="jr-steps">
                    {steps.map(({ icon: Icon, title, body }, index) => (
                      <li key={title}>
                        <span className="jr-step-icon">
                          <Icon aria-hidden="true" focusable="false" />
                          <b>{index + 1}</b>
                        </span>
                        <span>
                          <strong>{title}</strong>
                          <small>{body}</small>
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>

                <a className="jr-mail" href={`mailto:${email}`}>
                  <PiEnvelopeSimpleDuotone aria-hidden="true" focusable="false" />
                  <span>
                    <small>Prefer email?</small>
                    <strong>{email}</strong>
                  </span>
                </a>
              </aside>

              <RequirementForm />
            </div>
          </div>
        </section>
      </main>
      <Footer />
      <ScrollFade />
    </>
  );
}
