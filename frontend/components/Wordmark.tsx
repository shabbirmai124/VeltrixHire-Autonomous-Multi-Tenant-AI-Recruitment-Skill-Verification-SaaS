import Image from "next/image";
import { APP_NAME } from "@/lib/config";
import mark from "@/app/icon.svg";

export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2 font-display font-bold tracking-[-0.045em] text-slate-950">
      <Image src={mark} alt="" width={36} height={32} className="h-auto w-[1.55em]" unoptimized />
      {APP_NAME}
    </span>
  );
}
