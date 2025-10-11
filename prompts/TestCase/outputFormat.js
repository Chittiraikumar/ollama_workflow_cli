export function formatOutput(rawResponse, jsonWanted) {
  if (jsonWanted) {
    // Attempt to extract and pretty-print JSON
    try {
      const json = JSON.parse(rawResponse);
      return JSON.stringify(json, null, 2);
    } catch {
      // fallback raw response
      return rawResponse;
    }
  } else {
    // Plain text output return as-is
    return rawResponse;
  }
}
