export interface AsciiArt {
  id: string;
  name: string;
  art: string;
}

export interface AsciiCategory {
  id: string;
  name: string;
  thumbnail: string;
  items: AsciiArt[];
}

function lines(...rows: string[]): string {
  return rows.join("\n");
}

export const ASCII_ARCHIVE: AsciiCategory[] = [
  {
    id: "animals",
    name: "Animals",
    thumbnail: lines(
      " /\\_/\\",
      "( o.o )",
      " > ^ <"
    ),
    items: [
      {
        id: "cat",
        name: "Cat",
        art: lines(
          " /\\_/\\",
          "( o.o )",
          " > ^ <"
        ),
      },
      {
        id: "dog",
        name: "Dog",
        art: lines(
          "  __      _",
          "o'')}____//",
          " `_/      )",
          " (_(_/-(_/"
        ),
      },
    ],
  },
  {
    id: "computers",
    name: "Computers",
    thumbnail: lines(
      "+----+",
      "|    |",
      "+----+",
      " ----"
    ),
    items: [
      {
        id: "pc",
        name: "Desktop PC",
        art: lines(
          "  .----------------.",
          " | .--------------. |",
          " | |              | |",
          " | |   >_         | |",
          " | |              | |",
          " | '--------------' |",
          "  '----------------'",
          "       |      |",
          "       '------'"
        ),
      },
    ],
  },
  {
    id: "space",
    name: "Space",
    thumbnail: lines(
      "  *   .",
      ".   *",
      "  ."
    ),
    items: [
      {
        id: "rocket",
        name: "Rocket",
        art: lines(
          "    /\\",
          "   /  \\",
          "  /    \\",
          "  |    |",
          "  |    |",
          " /|    |\\",
          "/_|____|_\\",
          "   /\\/\\"
        ),
      },
    ],
  },
  {
    id: "music",
    name: "Music",
    thumbnail: lines(
      ":&:",
      " #",
      " #",
      "( )"
    ),
    items: [
      {
        id: "guitar",
        name: "Guitar",
        art: lines(
          " :&:",
          "  #",
          "  #",
          " ( )",
          " / \\",
          "(===)",
          " ---"
        ),
      },
    ],
  },
];
