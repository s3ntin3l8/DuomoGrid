import { useSyncExternalStore } from "react";
import { uploadAttachment, type Attachment } from "./api";
import { failure, type Message } from "./i18n";
import { preparePhoto, type Prepared } from "./photos";

export type Upload = {
  key: number;
  file: File;
  state: "waiting" | "sending" | "failed";
  /** 0 to 1. */
  progress: number;
  error: Message | null;
};

type Job = Upload & { token: string; done: (attachment: Attachment) => void };

/**
 * The files on their way, by listing. They live outside React, so leaving the listing or the tab neither stops an
 * upload nor moves it: each job was bound to its listing when it was added.
 */
const queues = new Map<string, Job[]>();
const running = new Set<string>();
const listeners = new Set<() => void>();
const NONE: Job[] = [];
let count = 0;

function set(listingId: string, jobs: Job[]) {
  if (jobs.length) queues.set(listingId, jobs);
  else queues.delete(listingId);
  listeners.forEach((listener) => listener());
}

function patch(listingId: string, key: number, change: Partial<Job>) {
  set(listingId, (queues.get(listingId) ?? NONE).map((job) => (job.key === key ? { ...job, ...change } : job)));
}

function drop(listingId: string, key: number) {
  set(listingId, (queues.get(listingId) ?? NONE).filter((job) => job.key !== key));
}

/** One after another for a listing. A failed file stays in the list and the next one starts. */
async function run(listingId: string) {
  if (running.has(listingId)) return;
  running.add(listingId);
  for (;;) {
    const job = queues.get(listingId)?.find((item) => item.state === "waiting");
    if (!job) break;
    patch(listingId, job.key, { state: "sending", progress: 0, error: null });
    try {
      const prepared: Prepared = await preparePhoto(job.file);
      const attachment = await uploadAttachment(job.token, listingId, prepared, (progress) => patch(listingId, job.key, { progress }));
      job.done(attachment);
      drop(listingId, job.key);
    } catch (reason: unknown) {
      patch(listingId, job.key, { state: "failed", error: failure(reason, "files.uploadFailed") });
    }
  }
  running.delete(listingId);
}

export function addUploads(listingId: string, token: string, files: File[], done: (attachment: Attachment) => void) {
  if (!files.length) return;
  const added = files.map((file): Job => ({ key: ++count, file, state: "waiting", progress: 0, error: null, token, done }));
  set(listingId, [...(queues.get(listingId) ?? NONE), ...added]);
  void run(listingId);
}

export function retryUpload(listingId: string, key: number, token: string) {
  patch(listingId, key, { state: "waiting", error: null, token });
  void run(listingId);
}

export const dismissUpload = drop;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useUploads(listingId: string): Upload[] {
  return useSyncExternalStore(subscribe, () => queues.get(listingId) ?? NONE);
}
