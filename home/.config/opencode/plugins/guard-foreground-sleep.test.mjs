import { expect, test } from "bun:test"
import plugin, {
  block_message,
  foreground_sleep_seconds,
} from "./guard-foreground-sleep.js"

test("measures explicit sleep calls", () => {
  expect(foreground_sleep_seconds("sleep 30; echo done")).toBe(30)
  expect(foreground_sleep_seconds("cd repo && sleep 2m")).toBe(120)
  expect(foreground_sleep_seconds("for i in 1 2; do echo x; sleep 7; done")).toBe(7)
  expect(foreground_sleep_seconds("sleep 1 4")).toBe(5)
})

test("ignores commands without sleep", () => {
  expect(foreground_sleep_seconds("echo hello")).toBe(0)
  expect(foreground_sleep_seconds("rg sleep src")).toBe(0)
  expect(foreground_sleep_seconds("sleep-helper")).toBe(0)
})

test("ignores quoted sleep text", () => {
  expect(foreground_sleep_seconds('echo "sleep 60"')).toBe(0)
  expect(foreground_sleep_seconds("echo 'sleep 60'")).toBe(0)
})

test("names the sleep duration and the alternative", () => {
  const message = block_message(30)
  expect(message).toContain("30 s")
  expect(message).toContain("background: true")
})

test("plugin exposes the expected id", () => {
  expect(plugin.id).toBe("personal.guard-foreground-sleep")
})
