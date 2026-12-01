import Image from "next/image";

export function Logo({ className = "size-10" }: { className?: string }) {
  return (
    <Image src="/logo.svg" alt="" width={96} height={96} unoptimized priority className={`${className} rounded-[22%]`} />
  );
}
