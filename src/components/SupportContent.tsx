import { Bot, Mail, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { SUPPORT_FAQ } from "@/lib/support-faq";

export function SupportContent({ supportEmail }: { supportEmail: string }) {
  return (
    <div className="space-y-6">
      <header>
        <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-accent">
          Player Desk
        </p>
        <h1 className="mt-1 text-2xl font-black tracking-wide">Support</h1>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">
          Quick answers for Royal Coins, matches and your account — or reach a referee below.
        </p>
      </header>

      <section aria-labelledby="faq-heading" className="panel p-4 sm:p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2
            id="faq-heading"
            className="font-display text-lg font-black uppercase tracking-wider text-foreground"
          >
            FAQ
          </h2>
          <span className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-accent">
            {SUPPORT_FAQ.length} answers
          </span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">Tap a question to open the answer.</p>
        <Accordion
          type="single"
          collapsible
          defaultValue={SUPPORT_FAQ[0]?.id}
          className="mt-2 w-full"
        >
          {SUPPORT_FAQ.map((item) => (
            <AccordionItem
              key={item.id}
              value={item.id}
              className="border-b border-black/40 last:border-b-0"
            >
              <AccordionTrigger className="min-h-11 rounded-md py-3.5 text-left font-display text-[15px] font-bold leading-snug tracking-wide text-foreground hover:text-accent hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card data-[state=open]:text-accent [&>svg]:size-4 [&>svg]:text-accent">
                {item.question}
              </AccordionTrigger>
              <AccordionContent className="pb-4 text-sm leading-relaxed text-muted-foreground">
                {item.answer}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>

      <section aria-labelledby="support-heading" className="panel p-4 sm:p-5">
        <h2
          id="support-heading"
          className="font-display text-lg font-black uppercase tracking-wider text-foreground"
        >
          Still need help?
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Can't find your answer? Reach a referee directly.
        </p>
        <div className="mt-4 space-y-3">
          <Button asChild className="w-full">
            <a href="https://t.me/Royale_SupportBot" target="_blank" rel="noopener noreferrer">
              <Bot aria-hidden="true" /> Open Support Bot
            </a>
          </Button>
          <Button asChild variant="outline" className="w-full">
            <a href="https://t.me/esportsroyale_support" target="_blank" rel="noopener noreferrer">
              <Send aria-hidden="true" /> Telegram Support
            </a>
          </Button>
          <Button asChild variant="outline" className="w-full">
            <a href={`mailto:${supportEmail}`}>
              <Mail aria-hidden="true" /> Email Support
            </a>
          </Button>
          <p className="break-all text-center text-xs text-muted-foreground">{supportEmail}</p>
        </div>
      </section>
    </div>
  );
}
