
export async function translateToArabic(text: string): Promise<string> {
  if (!text) return "";
  
  try {
    const response = await fetch("/api/translate-arabic", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || `Translation server returned status ${response.status}`);
    }

    const data = await response.json();
    return data.translated || "";
  } catch (error) {
    console.error("translateToArabic failure:", error);
    throw new Error(
      error instanceof Error 
        ? error.message 
        : "Could not translate. Please check your network and make sure Gemini API Key is configured."
    );
  }
}
