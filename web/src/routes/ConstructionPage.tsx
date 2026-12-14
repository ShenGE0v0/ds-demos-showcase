import { Link } from 'react-router';

export interface ConstructionPageProps {
  title: string;
  summary?: string;
}

/**
 * 莱茵生命风格「正在施工中」极简暖纸留白页面。
 */
export function ConstructionPage({ title, summary }: ConstructionPageProps) {
  return (
    <section
      className="relative flex h-full min-h-0 w-full flex-col items-center justify-center bg-[#f3eee5] px-6 text-center text-[#171410]"
      style={{ fontFamily: "'MiSans', var(--font-ui)" }}
    >
      <div className="flex max-w-md flex-col items-center">
        <p className="m-0 font-mono text-[11px] tracking-[0.22em] text-[#7c7263] uppercase">
          UNDER CONSTRUCTION
        </p>
        <h1 className="m-0 mt-3 text-2xl font-semibold tracking-[0.06em] text-[#171410]">
          {title}
        </h1>
        <span aria-hidden="true" className="my-5 block h-px w-10 bg-[#171410]/20" />
        <p className="m-0 text-sm font-medium tracking-[0.08em] text-[#5c5246]">正在施工中</p>
        <p className="m-0 mt-2 max-w-sm text-xs leading-relaxed text-[#7c7263]">
          {summary ?? '该页面正在按新设计重制，暂未开放。'}
        </p>
        <div className="mt-7 flex items-center gap-3 text-xs font-medium tracking-[0.04em]">
          <Link
            to="/"
            className="text-[#5c5246] no-underline transition-colors hover:text-[#171410]"
          >
            返回展示
          </Link>
          <span aria-hidden="true" className="select-none text-[#b5aa99]">
            /
          </span>
          <Link
            to="/demos"
            className="text-[#5c5246] no-underline transition-colors hover:text-[#171410]"
          >
            前往作品库
          </Link>
        </div>
      </div>
    </section>
  );
}
