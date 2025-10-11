export function formatOutput(rawResponse, jsonWanted) {
  if (jsonWanted) {
    try {
      const json = JSON.parse(rawResponse);
      return JSON.stringify(json, null, 2);
    } catch {
      return rawResponse;
    }
  } else {
    return rawResponse;
  }
}
