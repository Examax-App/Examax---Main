import Link from "@/components/ui/Link";
import type { FaqItem } from "@/components/sections/faqs";
import { AI_DAILY_LIMIT } from "@/lib/pricing";

const LINK = "font-medium text-steel underline decoration-dotted underline-offset-2 transition-colors hover:text-charcoal";

export const agentFaqs: FaqItem[] = [
  {
    question: "Czy podaje gotowe odpowiedzi?",
    answer: <p>Najpierw podpowiada, krok po kroku. Gotowe rozwiązanie pokaże dopiero wtedy, gdy kilka razy o&nbsp;nie poprosisz.</p>,
  },
  {
    question: "Ile mogę z nim rozmawiać?",
    answer: (
      <p>
        W&nbsp;planie Free masz {AI_DAILY_LIMIT.free} sesje nauki dziennie. Sesja to jedna rozmowa, w&nbsp;czacie albo przy zadaniu. Plany Pro i&nbsp;Max dają więcej sesji i&nbsp;dłuższe rozmowy.{" "}
        <Link href="/pricing" className={LINK}>
          Porównaj plany
        </Link>
      </p>
    ),
  },
  {
    question: "Co o mnie pamięta?",
    answer: <p>W&nbsp;planie Max może zapamiętywać krótkie informacje o&nbsp;tym, jak się uczysz. Możesz je przejrzeć, usunąć albo wyłączyć, podobnie jak historię rozmów. Wyniki nauki widzi dopiero po Twojej zgodzie.</p>,
  },
  {
    question: "Co dzieje się z moimi wiadomościami?",
    answer: (
      <p>
        Wiadomość, wcześniejszy fragment rozmowy i&nbsp;potrzebny kontekst nauki trafiają do zewnętrznych dostawców modelu AI. Nie dołączamy imienia, nazwiska, adresu e-mail ani zdjęcia. Wymagamy, aby dostawcy nie przechowywali rozmów i&nbsp;nie trenowali na nich modeli.{" "}
        <Link href="/legal/privacy#korepetytor-ai" className={LINK}>
          Polityka prywatności
        </Link>
      </p>
    ),
  },
  {
    question: "Kto może z niego korzystać?",
    answer: <p>Każdy, kto przygotowuje się do egzaminu ósmoklasisty albo matury z&nbsp;matematyki, polskiego lub angielskiego.</p>,
  },
  {
    question: "A jeśli się pomyli?",
    answer: <p>To możliwe, sztuczna inteligencja może się mylić. Same zadania pochodzą z&nbsp;arkuszy CKE. Jeśli coś się nie zgadza, sprawdź to w&nbsp;podręczniku albo zapytaj nauczyciela.</p>,
  },
];
