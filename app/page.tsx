import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "ShareMyFantasy — How would you bring it up?",
  description:
    "A new 18+ dating community for people who’d like to talk openly about their fantasies. Free to join at launch. The member area isn’t open yet.",
};

// Member access currently requires a simulated Didit Sandbox pass, so this
// page offers early accounts rather than advertising drafts as a live feature.
export default function Home() {
  return (
    <main className={styles.page}>
      <section className={`${styles.container} ${styles.hero}`} aria-labelledby="hero-heading">
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>A little curiosity. A place to start.</p>
          <h1 id="hero-heading" className={styles.headline}>
            How would you <em>bring it up?</em>
          </h1>
          <p className={styles.intro}>
            ShareMyFantasy is a new 18+ dating community for people who’d like to
            talk openly about their fantasies. Join as an early member while we
            get the member area ready.
          </p>
          <div className={styles.actions}>
            <Button asChild className={styles.joinButton}>
              <Link href="/sign-in" prefetch={false}>
                Join free <span aria-hidden="true">↗</span>
              </Link>
            </Button>
            <a href="#example-invitation" className={styles.exampleLink}>
              See an example <span aria-hidden="true">↓</span>
            </a>
          </div>
          <p className={styles.signupNote}>
            Sign up with an email code or Google, then choose your public username.
            The 18+ check comes before member access.
          </p>
          <p className={styles.launchNote}>
            Free to join at launch. The member area isn’t open yet.
          </p>
        </div>

        <article
          id="example-invitation"
          className={styles.invitation}
          aria-labelledby="invitation-heading"
          tabIndex={-1}
        >
          <p className={styles.invitationLabel}>Example invitation</p>
          <h2 id="invitation-heading">A drink before our first social?</h2>
          <p className={styles.invitationBody}>
            We’re curious about going to our first event together. We’d love to
            meet someone who’s been before and ask all the little questions. For
            this invitation, a drink and a chat is the whole plan.
          </p>
          <p className={styles.invitationFootnote}>
            An imagined invitation. A little food for thought.
          </p>
        </article>
      </section>

      <section className={styles.firstSentence} aria-labelledby="first-sentence-heading">
        <div className={`${styles.container} ${styles.notebookLayout}`}>
          <div>
            <p className={styles.eyebrow}>Finding the words</p>
            <h2 id="first-sentence-heading" className={styles.sectionHeading}>
              You can start with ‘I’ve never tried this before.’
            </h2>
            <p className={styles.sectionIntro}>
              You don’t need a perfect opening line. A question, a little curiosity,
              or knowing what feels comfortable is a good place to begin.
            </p>
          </div>
          <div className={styles.notebook}>
            <p>I’m curious about…</p>
            <p>I’d like to ask someone who…</p>
            <p>Before we make plans, I’d prefer…</p>
          </div>
        </div>
      </section>

      <section className={`${styles.container} ${styles.howItWorks}`} aria-labelledby="steps-heading">
        <p className={styles.eyebrow}>At your own pace</p>
        <h2 id="steps-heading" className={styles.sectionHeading}>What happens when you join?</h2>
        <ol className={styles.steps} role="list">
          <li>
            <span className={styles.stepNumber} aria-hidden="true">01</span>
            <h3>Create your account</h3>
            <p>Join with an email code or Google. No new password to remember.</p>
          </li>
          <li>
            <span className={styles.stepNumber} aria-hidden="true">02</span>
            <h3>Choose your public username</h3>
            <p>Pick the name you’ll use here. It’s separate from your login details.</p>
          </li>
          <li>
            <span className={styles.stepNumber} aria-hidden="true">03</span>
            <h3>You’re here early</h3>
            <p>
              After choosing a username, you’ll reach the 18+ check.
              The member area isn’t open yet, so this is where the journey pauses for now.
            </p>
          </li>
        </ol>
      </section>

      <section className={`${styles.container} ${styles.faq}`} aria-labelledby="faq-heading">
        <div>
          <p className={styles.eyebrow}>A few things you might be wondering</p>
          <h2 id="faq-heading" className={styles.sectionHeading}>Before you join</h2>
          <p className={styles.sectionIntro}>A little clarity makes the first step easier.</p>
        </div>
        <div className={styles.questions}>
          <details open>
            <summary>
              Could someone I know recognise me?
              <span aria-hidden="true" className={styles.faqIcon} />
            </summary>
            <p>
              You choose a public username, separate from your login details.
              A username you use elsewhere or identifying details you include
              could still help someone recognise you, so choose with care.
              The member area isn’t open yet.
            </p>
          </details>
          <details>
            <summary>
              Is it free?
              <span aria-hidden="true" className={styles.faqIcon} />
            </summary>
            <p>Yes. Joining is free at launch.</p>
          </details>
          <details>
            <summary>
              Why is there an age check?
              <span aria-hidden="true" className={styles.faqIcon} />
            </summary>
            <p>
              ShareMyFantasy is for adults aged 18 and over. The check comes after
              creating your account and choosing a public username, before you
              can enter the member area. The member area isn’t open yet.
            </p>
          </details>
          <details>
            <summary>
              Do I have to meet anyone?
              <span aria-hidden="true" className={styles.faqIcon} />
            </summary>
            <p>No. You decide whether you want to meet anyone.</p>
          </details>
        </div>
      </section>

      <section className={styles.finalCta} aria-labelledby="join-heading">
        <div className={styles.container}>
          <p className={styles.eyebrow}>Every beginning starts somewhere</p>
          <h2 id="join-heading" className={styles.sectionHeading}>
            Be one of the first to join ShareMyFantasy.
          </h2>
          <p className={styles.finalIntro}>
            Bring your curiosity. We’re getting things ready.
          </p>
          <Button asChild className={styles.finalJoinButton}>
            <Link href="/sign-in" prefetch={false}>
              Join free <span aria-hidden="true">↗</span>
            </Link>
          </Button>
          <p className={styles.finalNote}>
            Free to join at launch. The member area isn’t open yet.
          </p>
          <p className={styles.returningMember}>
            Already a member? <Link href="/sign-in" prefetch={false}>Sign in</Link>
          </p>
        </div>
      </section>
      <footer className={`${styles.container} ${styles.footer}`}>
        <span>ShareMyFantasy</span>
        <Link href="/business" prefetch={false} className="underline underline-offset-4">
          List your venue or holiday
        </Link>
        <span>For adults 18+. At your pace.</span>
      </footer>
    </main>
  );
}
