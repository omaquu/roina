// Decode into the same bounded choices for deep links, examples and manual play.
export function readOptions(params) {
  const value = params.get("jobs"),
    jobs = /^[0-8]$/.test(value) ? value : "auto";
  return {
    kernel: params.get("kernel") === "js" ? "js" : "blood",
    jobs,
    refill: jobs !== "0" && params.get("refill") === "1",
    profile: params.get("profile") !== "0",
  };
}
export function changeOptions(params, { kernel, jobs, refill, profile }) {
  if (
    !["js", "blood"].includes(kernel) ||
    typeof jobs !== "string" ||
    !/^([0-8]|auto)$/.test(jobs) ||
    typeof profile !== "boolean" ||
    typeof refill !== "boolean"
  )
    throw TypeError("Invalid test configuration");
  const next = new URLSearchParams(params);
  for (const field of ["kernel", "jobs", "refill", "profile"])
    next.delete(field);
  if (kernel === "js") next.set("kernel", "js");
  if (jobs !== "auto") next.set("jobs", jobs);
  if (refill && jobs !== "0") next.set("refill", "1");
  if (!profile) next.set("profile", "0");
  return next;
}
