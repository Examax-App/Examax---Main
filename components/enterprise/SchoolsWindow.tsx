import { CardFeed } from "@/components/enterprise/CardFeed";
import { cn } from "@/lib/cn";

/**
 * The teacher's window: `children` is the film, drawn at 1200px and scaled to
 * 710px, with what happens in the class arriving over its lower right corner.
 * On a phone the window is moved left past its sidebar, so the page is what
 * shows, with one card over its foot. Where there is little room the cards
 * step aside for a pop-up (`busy`).
 */
export function SchoolsWindow({ ref, busy, children }: { ref: React.Ref<HTMLDivElement>; busy: boolean; children: React.ReactNode }) {
  const aside = cn("transition-opacity duration-300 motion-reduce:transition-none", busy && "max-lg:opacity-0");
  return (
    <div ref={ref} aria-hidden inert className="relative mx-auto h-[322px] w-full select-none md:h-[372px] md:w-[710px]">
      {/* The soft outer frame, and the window in it: both fade out at the foot. */}
      <div className="absolute inset-0 max-md:overflow-hidden md:-inset-x-3 md:-top-3 [mask-image:linear-gradient(to_bottom,#000_62%,transparent_97%)]">
        <div className="absolute inset-0 hidden rounded-t-[20px] border border-b-0 border-white bg-white/50 shadow-[0_0_0_1px_rgb(0_0_0/0.04)] md:block" />
        <div className="absolute left-[-128px] top-0 h-[640px] w-[1200px] origin-top-left scale-[0.55] md:left-3 md:top-3 md:scale-[0.5917]">{children}</div>
      </div>
      <div className={cn("absolute bottom-0 left-[595px] z-10 hidden w-[240px] [mask-image:linear-gradient(to_bottom,#000_58%,transparent_96%)] md:block md:max-lg:left-[480px]", aside)}>
        <CardFeed of="class" show={2} className="pb-[8px]" />
      </div>
      <div className={cn("absolute inset-x-0 bottom-3 z-20 mx-auto w-[240px] md:hidden", aside)}>
        <CardFeed of="class" show={1} />
      </div>
    </div>
  );
}
