export default function DashboardWelcome({ firstName }: { firstName: string }) {
  return (
    <section className="pt-2">
      <p className="futura-medium text-[10px] uppercase tracking-[0.24em] text-[#c8abb3]">
        Good evening
      </p>
      <h1 className="futura-light mt-4 max-w-3xl text-[48px] leading-[1.08] text-[#f6f1ed] max-sm:text-[34px]">
        {firstName}, your family has 3 new whispers.
      </h1>
      <p className="futura-light mt-5 max-w-2xl text-base leading-7 text-[#d0bbc2]">
        Someone added a photograph. A story found another version. One memory is waiting for you.
      </p>
    </section>
  );
}
