import { useCountUp } from '@/lib/motion';

/** A figure that counts up to its value (see lib/motion). */
export default function CountUp({ value }: { value: string | number }) {
  return <>{useCountUp(value)}</>;
}
