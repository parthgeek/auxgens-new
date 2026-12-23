import Image from "next/image";
import SantaCap from "./festive/SantaCap";

type LogoLockupProps = {
  href: string;
  className: string;
  logoClassName: string;
  taglineClassName: string;
  /** Show the static (non-rotating) logo instead of the animated GIF. */
  still?: boolean;
  /** Put a Santa cap on the logo (only applies with `still`). */
  festive?: boolean;
};

export default function LogoLockup({
  href,
  className,
  logoClassName,
  taglineClassName,
  still = false,
  festive = false,
}: LogoLockupProps) {
  return (
    <a href={href} className={className} aria-label="Auxgens home">
      {still ? (
        <span className={`${logoClassName} logo-mark`}>
          <Image
            src="/logo-still.png"
            alt="Auxgens"
            width={360}
            height={285}
            className="logo-mark-img"
            priority
          />
          {festive && <SantaCap className="logo-mark-cap" />}
        </span>
      ) : (
        <Image
          src="/logo_3d.gif"
          alt="Auxgens"
          width={360}
          height={360}
          className={logoClassName}
          priority
          unoptimized
        />
      )}
      <span className={`${taglineClassName} logo-tagline-stack`} aria-hidden="true">
        <Image
          src="/logo-tagline-top.svg"
          alt=""
          width={432}
          height={33}
          className="logo-tagline-line"
          priority
        />
        <Image
          src="/logo-tagline-bottom.svg"
          alt=""
          width={446}
          height={33}
          className="logo-tagline-line"
          priority
        />
      </span>
    </a>
  );
}
