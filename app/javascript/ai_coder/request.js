export async function codingRequest(url, data) {
  const response = await fetch(url, {
    method: data === undefined ? "GET" : "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": document.querySelector('meta[name="csrf-token"]')?.content || ""
    },
    body: data === undefined ? undefined : JSON.stringify(data)
  })
  if (response.redirected) throw new Error("Your session ended. Sign in again.")
  if (!response.headers.get("Content-Type")?.includes("application/json")) throw new Error("The coding request failed.")
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || "The coding request failed.")
  return result
}
