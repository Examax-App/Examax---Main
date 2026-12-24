import { useMemo } from "react";
import { Plot } from "@/components/dashboard/ai/Plot";
import { CkeMarkdown } from "@/lib/cke/markdown";
import { splitPlots } from "@/lib/ai/plot";
import { holdBack, replyMarkdown } from "@/lib/ai/replyMarkdown";

/**
 * A tutor's words, wherever one speaks: drawn by the one renderer CKE text has, formulas and tables included (AI-core
 * item 1), with the tutor's own drawings between them (item 7).
 */
export function ReplyText({ text, arriving = false }: { text: string; arriving?: boolean }) {
  const parts = useMemo(() => {
    const split = splitPlots(text);
    return split.map((part, index) => ("plot" in part ? part : { markdown: replyMarkdown(arriving && index === split.length - 1 ? holdBack(part.text) : part.text) }));
  }, [text, arriving]);
  return (
    <>
      {parts.map((part, index) => ("plot" in part ? <Plot key={index} plot={part.plot} /> : <CkeMarkdown key={index} text={part.markdown} className="text-pretty [overflow-wrap:anywhere]" />))}
    </>
  );
}
