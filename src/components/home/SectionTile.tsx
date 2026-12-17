"use client";

import Image from "next/image";
import Link from "next/link";
import { ViewTransition, type ComponentType, type RefAttributes } from "react";
import { ArrowUpRight } from "lucide-react";
import { useAnimatedIcon, type AnimatedIconHandle } from "@/hooks/use-animated-icon";
import { cn } from "@/lib/utils";

type AnimatedIcon = ComponentType<
  { size?: number; className?: string; "aria-hidden"?: boolean } & RefAttributes<AnimatedIconHandle>
>;

interface SectionTileProps {
  href: string;
  slug: string;
  title: string;
  description?: string;
  icon: AnimatedIcon;
  featured?: boolean;
  cover?: string;
  className?: string;
}

/**
 * Card de seção da home. O título tem o mesmo nome de ViewTransition do
 * cabeçalho da página de destino, então "voa" até lá ao navegar.
 */
export function SectionTile({
  href,
  slug,
  title,
  description,
  icon: Icon,
  featured,
  cover,
  className,
}: SectionTileProps) {
  const icon = useAnimatedIcon<AnimatedIconHandle>();

  return (
    <Link
      href={href}
      transitionTypes={["nav-forward"]}
      {...icon.handlers}
      className={cn(
        "group relative flex h-full min-h-36 flex-col justify-between gap-6 overflow-hidden rounded-xl border bg-card p-5 outline-none transition-[border-color,background-color] duration-150 ease-out hover:border-foreground/20 hover:bg-accent/35 focus-visible:ring-2 focus-visible:ring-ring sm:p-6",
        cover && "isolate bg-[#091328] text-white hover:bg-[#091328]",
        className
      )}
    >
      {cover && (
        <div className="absolute inset-y-0 right-0 -z-10 w-[78%] max-w-xl">
          <Image src={cover} alt="" fill sizes="(max-width: 768px) 78vw, 576px" className="object-cover object-[70%_35%]" />
          <div className="absolute inset-0 bg-[linear-gradient(90deg,#091328,transparent_56%),linear-gradient(0deg,#091328df,transparent_55%)]" />
        </div>
      )}
      <div className="flex items-start justify-between gap-4">
        <Icon
          ref={icon.ref}
          size={featured ? 28 : 22}
          aria-hidden
          className={cover ? "text-amber-400" : "text-primary"}
        />
        <ArrowUpRight
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground/60 transition-[color,transform] duration-150 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground"
        />
      </div>
      <div className="space-y-2">
        <ViewTransition name={`page-title-${slug}`} share="morph" default="none">
          <h2
            className={cn(
              "w-fit font-display font-semibold leading-none tracking-tight",
              featured ? "text-4xl sm:text-5xl" : "text-2xl"
            )}
          >
            {title}
          </h2>
        </ViewTransition>
        {description && (
          <p className={cn("max-w-xs text-sm text-muted-foreground", cover && "text-slate-100")}>{description}</p>
        )}
      </div>
    </Link>
  );
}
