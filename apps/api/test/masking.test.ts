import { describe, expect, it } from "vitest";
import { maskNames, NAME_TITLES, NAME_TOKEN } from "../src/services/masking.js";

describe("maskNames: title rule", () => {
  it("masks a name after a title and keeps the title", () => {
    const result = maskNames("Alhaji Musa Bello arrived at the unit.");
    expect(result.text).toBe("Alhaji [name] arrived at the unit.");
    expect(result.masked).toBe(1);
  });

  it("accepts titles with and without a trailing dot", () => {
    expect(maskNames("Mr. Tunde Adisa shouted.").text).toBe(
      "Mr. [name] shouted.",
    );
    expect(maskNames("Mr Tunde Adisa shouted.").text).toBe(
      "Mr [name] shouted.",
    );
    expect(maskNames("Dr Kemi came late.").text).toBe("Dr [name] came late.");
  });

  it("is case-insensitive on the title", () => {
    expect(maskNames("CHIEF Danjuma spoke.").text).toBe("CHIEF [name] spoke.");
    expect(maskNames("chief Danjuma spoke.").text).toBe("chief [name] spoke.");
  });

  it("masks at most three name words", () => {
    const result = maskNames("Chief Ade Bola Kunle Femi left.");
    expect(result.text).toBe("Chief [name] Femi left.");
    expect(result.masked).toBe(1);
  });

  it("handles Yorùbá letters and tone marks", () => {
    expect(maskNames("Oga Ọlá Ṣọlá was there.").text).toBe(
      "Oga [name] was there.",
    );
    expect(maskNames("Baba Ìbíkẹ́mi spoke.").text).toBe("Baba [name] spoke.");
  });

  it("handles Igbo letters and tone marks", () => {
    expect(maskNames("Mazi Chukwuẹmeka Ọbị came.").text).toBe(
      "Mazi [name] came.",
    );
    expect(maskNames("Eze Ụzọ Ndị shouted.").text).toBe("Eze [name] shouted.");
  });

  it("handles Hausa letters", () => {
    expect(maskNames("Malam Ɗanladi Ƙasim spoke.").text).toBe(
      "Malam [name] spoke.",
    );
    expect(maskNames("Hajiya Ƴar'adua left.").text).toBe("Hajiya [name] left.");
  });

  it("handles decomposed combining marks", () => {
    const result = maskNames("Oga Ọlá spoke.");
    expect(result.text).toBe("Oga [name] spoke.");
    expect(result.masked).toBe(1);
  });

  it("handles hyphens and apostrophes inside a name", () => {
    expect(maskNames("Mrs Okon-Bassey left.").text).toBe("Mrs [name] left.");
    expect(maskNames("Sir D'Souza left.").text).toBe("Sir [name] left.");
  });

  it("allows a particle between name words", () => {
    expect(maskNames("Sheikh Yusuf ibn Ahmad prayed.").text).toBe(
      "Sheikh [name] prayed.",
    );
    expect(maskNames("Dr Pieter van Dalen spoke.").text).toBe(
      "Dr [name] spoke.",
    );
  });

  it("leaves a trailing particle alone", () => {
    expect(maskNames("Dr Pieter de la mesa.").text).toBe(
      "Dr [name] de la mesa.",
    );
  });

  it("keeps stacked titles and masks the name once", () => {
    expect(maskNames("Hon. Chief Musa Bello arrived.").text).toBe(
      "Hon. Chief [name] arrived.",
    );
    expect(maskNames("Alhaji Dr Sani spoke.").text).toBe(
      "Alhaji Dr [name] spoke.",
    );
  });

  it("treats a title-like name as the name when nothing follows", () => {
    expect(maskNames("Mr Obi left.").text).toBe("Mr [name] left.");
  });

  it("leaves a lower-case title with no name alone", () => {
    expect(maskNames("the chief arrived late").masked).toBe(0);
    expect(maskNames("oga at the top").text).toBe("oga at the top");
    expect(maskNames("mama put shop").text).toBe("mama put shop");
  });

  it("stops at sentence punctuation and line breaks", () => {
    expect(maskNames("Chief Musa, Bello and Ade left.").text).toBe(
      "Chief [name], Bello and Ade left.",
    );
    expect(maskNames("Chief Musa\nBello left.").text).toBe(
      "Chief [name]\nBello left.",
    );
    expect(maskNames("Chief\nMusa left.").masked).toBe(0);
  });
});

describe("maskNames: stop list", () => {
  it("does not treat common words after a title as names", () => {
    expect(maskNames("Officer In Charge came.").text).toBe(
      "Officer In Charge came.",
    );
    expect(maskNames("Sir The Door").masked).toBe(0);
    expect(maskNames("Nurse Said no.").masked).toBe(0);
    expect(maskNames("Chief He left.").masked).toBe(0);
  });

  it("leaves an office after a title alone (prompt 07 finding)", () => {
    expect(
      maskNames("The Chief Returning Officer read the results.").text,
    ).toBe("The Chief Returning Officer read the results.");
    expect(maskNames("Read the Chief Presiding Officer's notice.").masked).toBe(
      0,
    );
  });

  it("still masks a name that follows an office", () => {
    expect(maskNames("Chief Justice Adeyemi spoke.").text).toBe(
      "Chief Justice [name] spoke.",
    );
    expect(maskNames("Hon. Commissioner Bala Musa came.").text).toBe(
      "Hon. Commissioner [name] came.",
    );
    expect(maskNames("Chief Electoral Officer Bayo left.").text).toBe(
      "Chief Electoral Officer [name] left.",
    );
  });

  it("stops a name run at a stop word", () => {
    expect(maskNames("Chief Musa Told them.").text).toBe(
      "Chief [name] Told them.",
    );
  });
});

describe("maskNames: introducer rule", () => {
  it("masks a name after 'named' and 'called'", () => {
    expect(maskNames("A man named Musa Bello shouted.").text).toBe(
      "A man named [name] shouted.",
    );
    expect(maskNames("One man called Emeka Obi left.").text).toBe(
      "One man called [name] left.",
    );
  });

  it("masks after 'by name', 'known as' and 'name is'", () => {
    expect(maskNames("He is Ayo by name Ladipo.").text).toBe(
      "He is Ayo by name [name].",
    );
    expect(maskNames("The agent, known as Tunde Bakare, left.").text).toBe(
      "The agent, known as [name], left.",
    );
    expect(maskNames("My name is Zainab Lawal.").text).toBe(
      "My name is [name].",
    );
  });

  it("works in Pidgin", () => {
    expect(maskNames("The man name na Emeka Okoro.").text).toBe(
      "The man name na [name].",
    );
    expect(maskNames("Di man wey dem dey call Segun Aina don run.").text).toBe(
      "Di man wey dem dey call [name] don run.",
    );
  });

  it("keeps a title after an introducer", () => {
    expect(maskNames("named Chief Musa Bello").text).toBe("named Chief [name]");
  });

  it("leaves an introducer with no capitalised name alone", () => {
    expect(maskNames("He was called late and named nothing.").masked).toBe(0);
  });
});

describe("maskNames: names written another way (S5.5, final audit)", () => {
  it.each([
    ["Chief MUSA BELLO took a box.", "Chief [name] took a box."],
    ["CHIEF MUSA told voters to go.", "CHIEF [name] told voters to go."],
    ["Mr Musa BELLO left.", "Mr [name] left."],
    ["Mr A. Bello left.", "Mr [name] left."],
    ["Dr. M.K. Bello left.", "Dr. [name] left."],
    ["Mr Musa A. Bello left.", "Mr [name] left."],
    ["Presiding officer: Musa Bello", "Presiding officer: [name]"],
    ['Chief "Musa Bello" left.', 'Chief "[name]" left.'],
    ["The agent (Mr 'Musa Bello') left.", "The agent (Mr [name]) left."],
    ["A man named (Musa) left.", "A man named ([name]) left."],
  ])("masks %j", (text, expected) => {
    expect(maskNames(text)).toEqual({ text: expected, masked: 1 });
  });
});

describe("maskNames: exclusions", () => {
  it("never masks a polling unit code", () => {
    expect(maskNames("Chief SIM-12345 was open.").text).toBe(
      "Chief SIM-12345 was open.",
    );
    expect(maskNames("Reported at SIM-00042 by Mr Musa Bello.").text).toBe(
      "Reported at SIM-00042 by Mr [name].",
    );
  });

  it("never masks an election or service acronym", () => {
    expect(maskNames("Officer INEC said no.").masked).toBe(0);
    expect(maskNames("Mr BVAS failed.").masked).toBe(0);
    expect(maskNames("Dr PU five.").masked).toBe(0);
  });
});

describe("maskNames: whole texts", () => {
  it("masks two names across sentences and counts both", () => {
    const result = maskNames(
      "Alhaji Musa Bello pushed the queue. Later, a woman called Ngozi Eze said the box was open.",
    );
    expect(result.text).toBe(
      "Alhaji [name] pushed the queue. Later, a woman called [name] said the box was open.",
    );
    expect(result.masked).toBe(2);
  });

  it("is idempotent", () => {
    const inputs = [
      "Hon. Chief Musa Bello arrived.",
      "named Chief Musa Bello",
      "Alhaji Dr Sani and Mrs Ọlá Ṣọlá met a man called Emeka.",
      "Chief Ade Bola Kunle Femi left.",
    ];
    for (const input of inputs) {
      const once = maskNames(input);
      const twice = maskNames(once.text);
      expect(twice.text).toBe(once.text);
      expect(twice.masked).toBe(0);
    }
  });

  it("does not change text that already holds the token", () => {
    expect(maskNames(`Mr ${NAME_TOKEN} left.`)).toEqual({
      text: "Mr [name] left.",
      masked: 0,
    });
  });

  it("returns an empty string unchanged", () => {
    expect(maskNames("")).toEqual({ text: "", masked: 0 });
  });

  it("handles 10,000 characters quickly", () => {
    const chunk = "Chief Musa Bello said the queue was long. ";
    const input = chunk.repeat(Math.ceil(10_000 / chunk.length));
    const started = Date.now();
    const result = maskNames(input);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(result.masked).toBe(Math.ceil(10_000 / chunk.length));
    expect(result.text).not.toContain("Musa");
  });

  it("handles a long run of capitalised words without stalling", () => {
    const input = "Chief " + "Aa ".repeat(4000);
    expect(maskNames(input).masked).toBe(1);
  });

  it("exposes the title list in lower case without dots", () => {
    expect(NAME_TITLES).toContain("alhaji");
    expect(
      NAME_TITLES.every((t) => t === t.toLowerCase() && !t.includes(".")),
    ).toBe(true);
  });

  it("misses a bare name with no title (a stated limit)", () => {
    const result = maskNames("Musa told voters to leave.");
    expect(result.text).toBe("Musa told voters to leave.");
    expect(result.masked).toBe(0);
  });

  it("misses a lower-case name after a title (a stated limit)", () => {
    expect(maskNames("Chief musa left.").text).toBe("Chief musa left.");
  });
});
