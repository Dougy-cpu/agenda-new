export interface Speaker {
  name: string;
  title: string;
  company: string;
  photo: string;
  bio: string;
}

export interface Session {
  id: string;
  time: string;
  duration: string;
  title: string;
  description: string;
  type: "keynote" | "talk" | "workshop" | "break" | "panel";
  room?: string;
  speakers: Speaker[];
  tags?: string[];
}

export interface DaySchedule {
  date: string;
  label: string;
  sessions: Session[];
}

export const agendaData: DaySchedule[] = [
  {
    date: "2026-06-15",
    label: "Day 1 — Monday, June 15",
    sessions: [
      {
        id: "d1-registration",
        time: "8:00 AM",
        duration: "60 min",
        title: "Registration & Morning Coffee",
        description:
          "Pick up your badge, grab a coffee, and connect with fellow attendees before the day kicks off.",
        type: "break",
        room: "Main Lobby",
        speakers: [],
      },
      {
        id: "d1-opening",
        time: "9:00 AM",
        duration: "45 min",
        title: "Opening Keynote: The Future of Human-Centered Design",
        description:
          "An inspiring look at how design thinking is reshaping industries — and why empathy is the most powerful tool in any innovator's toolkit.",
        type: "keynote",
        room: "Main Stage",
        tags: ["Design", "Innovation"],
        speakers: [
          {
            name: "Alexandra Chen",
            title: "Chief Design Officer",
            company: "Meridian Labs",
            photo: "https://api.dicebear.com/9.x/avataaars/svg?seed=Alexandra&backgroundColor=b6e3f4",
            bio: "Alexandra has spent 20 years pioneering human-centered design at some of the world's most innovative companies. She believes great design starts with listening.",
          },
        ],
      },
      {
        id: "d1-talk1",
        time: "10:00 AM",
        duration: "40 min",
        title: "Building Resilient Systems at Scale",
        description:
          "Lessons learned from scaling distributed systems to handle millions of concurrent users — without losing sleep over it.",
        type: "talk",
        room: "Hall A",
        tags: ["Engineering", "Infrastructure"],
        speakers: [
          {
            name: "Marcus Rivera",
            title: "Principal Engineer",
            company: "CloudBase",
            photo: "https://api.dicebear.com/9.x/avataaars/svg?seed=Marcus&backgroundColor=c0aede",
            bio: "Marcus leads infrastructure engineering at CloudBase, where he has built systems serving over 50 million daily active users.",
          },
        ],
      },
      {
        id: "d1-break1",
        time: "10:45 AM",
        duration: "15 min",
        title: "Coffee Break",
        description: "Recharge and network with fellow attendees.",
        type: "break",
        room: "Foyer",
        speakers: [],
      },
      {
        id: "d1-workshop1",
        time: "11:00 AM",
        duration: "90 min",
        title: "Workshop: Rapid Prototyping with AI Tools",
        description:
          "Hands-on session where you'll use the latest AI-assisted design and code tools to prototype a product idea from zero to demo in 90 minutes.",
        type: "workshop",
        room: "Workshop Room B",
        tags: ["AI", "Workshop", "Design"],
        speakers: [
          {
            name: "Priya Nair",
            title: "Head of Product",
            company: "Studiocraft",
            photo: "https://api.dicebear.com/9.x/avataaars/svg?seed=Priya&backgroundColor=ffdfbf",
            bio: "Priya leads product at Studiocraft and is passionate about making creative tools accessible to everyone.",
          },
          {
            name: "James Okafor",
            title: "Senior UX Researcher",
            company: "Studiocraft",
            photo: "https://api.dicebear.com/9.x/avataaars/svg?seed=James&backgroundColor=d1d4f9",
            bio: "James specializes in user research methodologies that surface unexpected insights and drive product direction.",
          },
        ],
      },
      {
        id: "d1-lunch",
        time: "12:30 PM",
        duration: "60 min",
        title: "Lunch Break",
        description: "Enjoy a catered lunch in the dining hall. Vegetarian and gluten-free options available.",
        type: "break",
        room: "Dining Hall",
        speakers: [],
      },
      {
        id: "d1-panel1",
        time: "1:30 PM",
        duration: "60 min",
        title: "Panel: Is Web3 Still Relevant in 2026?",
        description:
          "A candid discussion with founders and builders who have been in the trenches of decentralized tech — what worked, what didn't, and where things are actually heading.",
        type: "panel",
        room: "Main Stage",
        tags: ["Web3", "Panel"],
        speakers: [
          {
            name: "Sofia Larsson",
            title: "Co-founder & CEO",
            company: "Blockframe",
            photo: "https://api.dicebear.com/9.x/avataaars/svg?seed=Sofia&backgroundColor=ffd5dc",
            bio: "Sofia built and exited two Web3 startups and now advises early-stage founders navigating decentralized tech.",
          },
          {
            name: "Daniel Kim",
            title: "CTO",
            company: "Open Ledger",
            photo: "https://api.dicebear.com/9.x/avataaars/svg?seed=Daniel&backgroundColor=b6e3f4",
            bio: "Daniel is a protocol engineer focused on making blockchain infrastructure invisible to end users.",
          },
        ],
      },
      {
        id: "d1-talk2",
        time: "2:45 PM",
        duration: "40 min",
        title: "Designing for Neurodiversity",
        description:
          "How to build digital products that are genuinely inclusive for users with ADHD, dyslexia, autism, and other cognitive differences.",
        type: "talk",
        room: "Hall A",
        tags: ["Accessibility", "Design", "Inclusion"],
        speakers: [
          {
            name: "Jordan Lee",
            title: "Accessibility Lead",
            company: "Humane Tech",
            photo: "https://api.dicebear.com/9.x/avataaars/svg?seed=Jordan&backgroundColor=c0aede",
            bio: "Jordan advocates for digital accessibility and has helped 100+ organizations audit and improve their products for neurodiverse users.",
          },
        ],
      },
      {
        id: "d1-closing",
        time: "4:00 PM",
        duration: "30 min",
        title: "Day 1 Wrap-Up & Networking Hour",
        description:
          "Reflections on the day, housekeeping for Day 2, and an invitation to mingle over drinks and snacks.",
        type: "break",
        room: "Main Stage & Foyer",
        speakers: [],
      },
    ],
  },
  {
    date: "2026-06-16",
    label: "Day 2 — Tuesday, June 16",
    sessions: [
      {
        id: "d2-welcome",
        time: "9:00 AM",
        duration: "15 min",
        title: "Day 2 Welcome & Announcements",
        description: "Quick recap of Day 1 highlights and a preview of today's sessions.",
        type: "break",
        room: "Main Stage",
        speakers: [],
      },
      {
        id: "d2-keynote",
        time: "9:15 AM",
        duration: "50 min",
        title: "Keynote: Leadership in the Age of Uncertainty",
        description:
          "In a world of rapid change, great leaders don't have all the answers — they ask better questions. A talk on adaptive leadership, psychological safety, and building teams that thrive under pressure.",
        type: "keynote",
        room: "Main Stage",
        tags: ["Leadership", "Culture"],
        speakers: [
          {
            name: "Fatima Al-Hassan",
            title: "Executive Coach & Author",
            company: "Aligned Leaders",
            photo: "https://api.dicebear.com/9.x/avataaars/svg?seed=Fatima&backgroundColor=ffdfbf",
            bio: "Fatima coaches C-suite leaders at Fortune 500 companies and is the author of 'Lead Without Fear', a bestselling guide to adaptive leadership.",
          },
        ],
      },
      {
        id: "d2-talk1",
        time: "10:15 AM",
        duration: "40 min",
        title: "The Data Behind Great Products",
        description:
          "How to build a data-informed culture without drowning in dashboards — practical frameworks for separating signal from noise.",
        type: "talk",
        room: "Hall A",
        tags: ["Data", "Product"],
        speakers: [
          {
            name: "Lena Park",
            title: "VP of Analytics",
            company: "Numetric",
            photo: "https://api.dicebear.com/9.x/avataaars/svg?seed=Lena&backgroundColor=d1d4f9",
            bio: "Lena has built analytics practices from the ground up at three high-growth startups and is obsessed with making data accessible to non-technical teams.",
          },
        ],
      },
      {
        id: "d2-lunch",
        time: "12:00 PM",
        duration: "60 min",
        title: "Lunch & Roundtables",
        description:
          "Self-organized lunch roundtables on topics voted by attendees. Sign-up boards in the dining hall.",
        type: "break",
        room: "Dining Hall",
        speakers: [],
      },
      {
        id: "d2-workshop2",
        time: "1:00 PM",
        duration: "90 min",
        title: "Workshop: Writing That Actually Gets Read",
        description:
          "A practical writing workshop for founders, PMs, and marketers who want to communicate clearly and persuasively — no fluff, no jargon.",
        type: "workshop",
        room: "Workshop Room C",
        tags: ["Communication", "Workshop"],
        speakers: [
          {
            name: "Tom Walsh",
            title: "Head of Content",
            company: "Clarity Co.",
            photo: "https://api.dicebear.com/9.x/avataaars/svg?seed=Tom&backgroundColor=ffd5dc",
            bio: "Tom has written copy and content strategy for startups and global brands. He believes most business writing is 40% longer than it needs to be.",
          },
        ],
      },
      {
        id: "d2-closing-keynote",
        time: "3:00 PM",
        duration: "45 min",
        title: "Closing Keynote: Building a Company Worth Coming Back To",
        description:
          "What truly separates the companies people love to work at from the ones they just tolerate? A talk on culture, purpose, and the hard work of building a place people want to be.",
        type: "keynote",
        room: "Main Stage",
        tags: ["Culture", "Leadership"],
        speakers: [
          {
            name: "Marcus Rivera",
            title: "Principal Engineer",
            company: "CloudBase",
            photo: "https://api.dicebear.com/9.x/avataaars/svg?seed=Marcus2&backgroundColor=b6e3f4",
            bio: "Marcus closes out the conference with a personal and candid reflection on what he's learned building teams across three decades.",
          },
        ],
      },
      {
        id: "d2-farewell",
        time: "3:45 PM",
        duration: "30 min",
        title: "Farewell Reception",
        description: "Drinks, networking, and a proper send-off. Thank you for being here.",
        type: "break",
        room: "Foyer",
        speakers: [],
      },
    ],
  },
];

export const conferenceInfo = {
  name: "Innovate 2026",
  tagline: "Two Days of Ideas That Move the World Forward",
  dates: "June 15–16, 2026",
  venue: "The Grand Convention Center, San Francisco",
};
