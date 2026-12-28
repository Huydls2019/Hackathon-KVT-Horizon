import { AnimatePresence, motion, useInView, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import type { HTMLMotionProps } from 'framer-motion';
import { Check, CircleAlert, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { uiEase, uiSpring } from './motionStyle';
import { sparkFromClick } from './sparkFx';

interface CounterProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
  locale?: string;
}

export function AnimatedCounter({ value, decimals = 0, prefix = '', suffix = '', className = '', locale = 'en-US' }: CounterProps) {
  const node = useRef<HTMLSpanElement>(null);
  const inView = useInView(node, { once: true, amount: 0.3 });
  const reduced = useReducedMotion();
  const spring = useSpring(0, uiSpring);
  const formatter = useMemo(() => new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }), [locale, decimals]);
  const displayed = useTransform(spring, number => `${prefix}${formatter.format(number)}${suffix}`);
  const finalValue = `${prefix}${formatter.format(value)}${suffix}`;

  useEffect(() => {
    if (reduced) spring.jump(value);
    else if (inView) spring.set(value);
  }, [inView, reduced, spring, value]);

  return <span ref={node} className={`kvt-metric ${className}`}>
    <span className="sr-only">{finalValue}</span>
    {reduced ? <span aria-hidden="true">{finalValue}</span> : <motion.span aria-hidden="true">{displayed}</motion.span>}
  </span>;
}

interface ToastProps {
  message?: string;
  onDismiss: () => void;
  duration?: number;
  notificationKind?: 'success' | 'error';
}

export function Toast({ message, onDismiss, duration = 2500, notificationKind = 'success' }: ToastProps) {
  const reduced = useReducedMotion();
  const dismiss = useRef(onDismiss);
  const remainingRef = useRef(duration);
  const startTimeRef = useRef(0);
  const [hovered, setHovered] = useState(false);
  const [hidden, setHidden] = useState(() => (typeof document !== 'undefined' ? document.hidden : false));

  useEffect(() => { dismiss.current = onDismiss; }, [onDismiss]);

  useEffect(() => {
    remainingRef.current = duration;
  }, [duration, message]);

  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    if (!message || hovered || hidden) return;
    startTimeRef.current = performance.now();
    const timer = window.setTimeout(() => dismiss.current(), Math.max(0, remainingRef.current));
    return () => {
      window.clearTimeout(timer);
      const elapsed = performance.now() - startTimeRef.current;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
    };
  }, [hidden, hovered, message]);

  const Icon = notificationKind === 'error' ? CircleAlert : Check;
  return <AnimatePresence>
    {message && (
      <motion.div
        key={message}
        className={`kvt-toast ${notificationKind}`}
        style={{ transformOrigin: 'bottom right' }}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        initial={reduced ? false : { opacity: 0, y: 12, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={reduced ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.97, transition: { duration: 0.14, ease: uiEase } }}
        transition={{ duration: reduced ? 0 : 0.22, ease: uiEase }}
      >
        <Icon size={18} aria-hidden="true" />
        <span role={notificationKind === 'error' ? 'alert' : 'status'}>{message}</span>
        <button type="button" onClick={onDismiss} aria-label="Dismiss notification"><X size={16} /></button>
      </motion.div>
    )}
  </AnimatePresence>;
}

type GlowButtonProps = HTMLMotionProps<'button'> & { variant?: 'primary' | 'secondary' };

export function GlowButton({ variant = 'primary', className = '', type = 'button', children, ...props }: GlowButtonProps) {
  const reduced = useReducedMotion();
  const targetX = useMotionValue(0);
  const targetY = useMotionValue(0);
  const x = useSpring(targetX, uiSpring);
  const y = useSpring(targetY, uiSpring);
  return <motion.button type={type} className={`glow-button ${variant} ${className}`} whileTap={reduced || props.disabled ? undefined : { scale: .97 }}
    {...props} onPointerMove={event => {
      if (!reduced && !props.disabled && event.pointerType === 'mouse') {
        const rect = event.currentTarget.getBoundingClientRect();
        const relX = event.clientX - rect.left;
        const relY = event.clientY - rect.top;
        event.currentTarget.style.setProperty('--bx', `${relX.toFixed(1)}px`);
        event.currentTarget.style.setProperty('--by', `${relY.toFixed(1)}px`);
        targetX.set(8 * (relX / rect.width - .5));
        targetY.set(8 * (relY / rect.height - .5));
      }
      props.onPointerMove?.(event);
    }} onPointerLeave={event => {
      targetX.set(0);
      targetY.set(0);
      props.onPointerLeave?.(event);
    }} onClick={event => {
      if (!props.disabled) sparkFromClick(event, variant === 'primary' ? 'mint' : 'solar');
      props.onClick?.(event);
    }}><motion.span className="magnetic-content" style={reduced ? undefined : { x, y }}>{children}</motion.span></motion.button>;
}
