"use client";
import { useState, useRef } from "react";
import Link from "next/link";
import {
  ChevronRight,
  Menu,
  X,
  Heart,
  Gift,
  Building2,
  Landmark,
  Mail,
  QrCode,
  Bell,
  Users,
  ChartNoAxesCombined,
  ShieldCheck,
  Flower2,
  Laptop,
  ImageIcon,
  MessageCircle,
  CheckCircle,
  Check,
  SquarePen,
  PartyPopper,
  Settings,
  Clock,
  Star,
  CalendarDays,
  ClipboardCheck,
  Play,
} from "lucide-react";
import PlanCatalog from "@/components/public/PlanCatalog";
import "./home.css";

export default function Home() {
  const [hindi, setHindi] = useState(false);
  const [menu, setMenu] = useState(false);
  const [index, setIndex] = useState(0);
  const [answered, setAnswered] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const t = (hi: string, en: string) => (hindi ? hi : en);
  function preview(i: number) {
    setIndex(i);
    setAnswered(false);
    dialog.current?.showModal();
  }
  const occasions = [
    [
      Heart,
      "विवाह",
      "Wedding",
      "परिवारों के लिए",
      "For families",
      "शुभ विवाह",
      "Wedding reception",
      t("विवाह समारोह", "Wedding events"),
      t(
        "व्यक्तिगत निमंत्रण|WhatsApp संदेश|विवाह के कार्यक्रम|परिवार अनुसार सूची|उपस्थिति की पुष्टि|तय समय पर रिमाइंडर|QR प्रवेश पास",
        "Personal invitations|WhatsApp delivery|Wedding functions|Family guest lists|RSVP tracking|Event reminders|QR guest passes",
      ),
      t(
        "विवाह, सगाई और पारिवारिक समारोह",
        "Weddings, engagements & family celebrations",
      ),
    ],
    [
      Gift,
      "उत्सव",
      "Celebrations",
      "सामाजिक आयोजनों के लिए",
      "For communities",
      "जन्मदिन समारोह",
      "Birthday celebration",
      t("उत्सव और पार्टियाँ", "Celebrations & parties"),
      t(
        "जन्मदिन|वर्षगांठ|सगाई|पारिवारिक समारोह|WhatsApp निमंत्रण|अतिथि की पुष्टि|स्वचालित रिमाइंडर",
        "Birthday invitations|Anniversaries|Engagements|Family gatherings|WhatsApp invites|Guest confirmation|Auto reminders",
      ),
      t(
        "जन्मदिन, वर्षगांठ और खास अवसर",
        "Birthdays, anniversaries & special gatherings",
      ),
    ],
    [
      Building2,
      "कॉर्पोरेट आयोजन",
      "Corporate Events",
      "व्यवसायों के लिए",
      "For businesses",
      "वार्षिक सम्मेलन",
      "Annual conference",
      t("कॉर्पोरेट आयोजन", "Corporate events"),
      t(
        "व्यावसायिक निमंत्रण|सम्मेलन और सेमिनार|प्रदर्शनी|अतिथि सूची|RSVP प्रबंधन|तय समय पर संदेश|QR चेक-इन",
        "Corporate invitations|Conferences|Exhibitions|Guest lists|RSVP management|Scheduled messages|QR check-in",
      ),
      t("सम्मेलन, सेमिनार और प्रदर्शनियाँ", "Conferences, seminars & exhibitions"),
    ],
    [
      Landmark,
      "धार्मिक आयोजन",
      "Spiritual Events",
      "धार्मिक संस्थाओं के लिए",
      "For spiritual groups",
      "सत्संग",
      "Spiritual gathering",
      t("धार्मिक एवं आध्यात्मिक आयोजन", "Spiritual & religious events"),
      t(
        "कथा और सत्संग|धार्मिक अनुष्ठान|आध्यात्मिक सभा|त्योहार के निमंत्रण|श्रद्धालु सूची|WhatsApp रिमाइंडर|समय और स्थान",
        "Katha & satsang|Religious functions|Spiritual gatherings|Festival invitations|Devotee lists|WhatsApp reminders|Venue details",
      ),
      t("कथा, सत्संग और धार्मिक उत्सव", "Katha, satsang & religious festivals"),
    ],
  ] as const;
  const features = [
    [Mail, t("व्यक्तिगत निमंत्रण", "Personalized invitations")],
    [Users, t("अतिथि प्रबंधन", "Smart guest management")],
    [MessageCircle, t("WhatsApp संदेश", "Automated WhatsApp messages")],
    [ClipboardCheck, t("आसान RSVP प्रबंधन", "Easy RSVP management")],
    [QrCode, t("QR चेक-इन", "QR-based check-in")],
    [ChartNoAxesCombined, t("आयोजन डैशबोर्ड", "Event dashboard")],
    [CalendarDays, t("एक से अधिक आयोजन", "Multi-event management")],
    [ShieldCheck, t("प्रवेश सत्यापन", "Guest pass verification")],
  ] as const;
  const steps = [
    [CalendarDays, t("आयोजन चुनें", "Choose your event")],
    [SquarePen, t("जानकारी जोड़ें", "Add event details")],
    [ImageIcon, t("निमंत्रण तैयार करें", "Prepare your invitation")],
    [Users, t("अतिथि सूची जोड़ें", "Import your guests")],
    [MessageCircle, t("WhatsApp पर भेजें", "Send via WhatsApp")],
    [CheckCircle, t("उपस्थिति देखें", "Track RSVPs & attendance")],
    [PartyPopper, t("स्वागत करें", "Welcome your guests")],
  ] as const;
  const platform = [
    [ClipboardCheck, t("डिजिटल निमंत्रण", "Digital invitations")],
    [MessageCircle, t("WhatsApp संदेश", "WhatsApp integration")],
    [Users, t("अतिथि समूह", "Guest groups")],
    [ChartNoAxesCombined, t("आयोजन विश्लेषण", "Event analytics")],
    [Settings, t("आयोजन सेटिंग", "Event settings")],
    [Bell, t("रिमाइंडर", "Scheduled reminders")],
  ] as const;
  const benefits = [
    [Laptop, t("सरल आयोजन प्रबंधन", "Organize events easily")],
    [Users, t("अतिथियों से जुड़े रहें", "Keep guests informed")],
    [Clock, t("समय बचाएं", "Save time with reminders")],
    [ChartNoAxesCombined, t("जवाब के अनुसार योजना बनाएं", "Plan around RSVPs")],
    [Star, t("व्यक्तिगत स्वागत", "Personalize each welcome")],
    [Settings, t("हर आयोजन के अनुरूप", "Adapt to any occasion")],
  ] as const;
  const faq = [
    [
      t("NimantranAI क्या है?", "What is NimantranAI?"),
      t(
        "यह निमंत्रण भेजने, अतिथियों के जवाब देखने और प्रवेश प्रबंधन का एक प्लेटफ़ॉर्म है।",
        "NimantranAI helps organizers send invitations, track replies and check guests in.",
      ),
    ],
    [
      t("अतिथि प्रबंधन कैसे काम करता है?", "How does guest management work?"),
      t(
        "अतिथियों को जोड़ें या सूची आयात करें, समूह बनाएं और उनके जवाब देखें।",
        "Add guests individually or import a list, organize groups and review replies.",
      ),
    ],
    [
      t("कौन से आयोजन कर सकते हैं?", "What types of events can I manage?"),
      t(
        "विवाह, जन्मदिन, कॉर्पोरेट सम्मेलन और आध्यात्मिक कार्यक्रम आयोजित कर सकते हैं।",
        "You can organize weddings, parties, conferences and spiritual gatherings.",
      ),
    ],
    [
      t("क्या मैं उपस्थिति देख सकता हूँ?", "Can I track RSVPs and attendance?"),
      t(
        "हाँ। RSVP में जवाब देखें और चेक-इन पर QR पास स्कैन करें।",
        "Yes. Review responses in RSVP and scan QR passes to record arrivals.",
      ),
    ],
    [
      t(
        "क्या WhatsApp पर निमंत्रण भेज सकते हैं?",
        "Can I send invitations via WhatsApp?",
      ),
      t(
        "हाँ। WhatsApp सेटअप के बाद उपलब्ध क्रेडिट से निमंत्रण भेजें।",
        "Yes. Once WhatsApp is configured, you can send invitations using available credits.",
      ),
    ],
    [
      t("प्लान कैसे चुनें?", "How do I choose a plan?"),
      t(
        "अतिथियों की सीमा, अवधि और WhatsApp क्रेडिट की तुलना करें।",
        "Compare guest limits, validity and WhatsApp credits on the pricing page.",
      ),
    ],
  ];
  const pricingHref = hindi ? "/pricing?lang=hi" : "/pricing";
  const links = [
    ["#home", t("होम", "Home")],
    ["#about", t("परिचय", "About Us")],
    ...occasions.map(([, h, e], i) => ["#event" + i, t(h, e)]),
    ["#features", t("विशेषताएँ", "Features")],
    [pricingHref, t("प्लान", "Pricing")],
    ["/contact", t("संपर्क", "Contact Us")],
  ];
  const signup = (
    <Link href="/signup" className="primary">
      {t("आयोजन बनाएं", "Create Your Event")}
      <ChevronRight />
    </Link>
  );
  const checklist = (s: string) => (
    <ul>
      {s.split("|").map((line) => (
        <li key={line}>
          <Check />
          {line}
        </li>
      ))}
    </ul>
  );
  return (
    <div className="nim" id="home" lang={hindi ? "hi" : "en"}>
      <header>
        <div className="bar">
          <a className="brand" href="#home" aria-label="NimantranAI.in" />
          <nav className={menu ? "open" : ""}>
            {links.map(([url, label]) => (
              <Link key={url} href={url} onClick={() => setMenu(false)}>
                {label}
              </Link>
            ))}
          </nav>
          <div className="lang">
            {[false, true].map((hi) => (
              <button
                key={String(hi)}
                lang={hi ? "hi" : "en"}
                aria-pressed={hi === hindi}
                onClick={() => setHindi(hi)}
              >
                {hi ? "हिंदी" : "English"}
              </button>
            ))}
          </div>
          <Link className="outline" href="/login">
            {t("लॉग इन", "Login")}
          </Link>
          <Link className="primary" href="/signup">
            {t("शुरू करें", "Get Started")}
          </Link>
          <button
            className="toggle"
            aria-label={t("मेन्यू", "Menu")}
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      <main>
        <section className="hero">
          <div className="copy">
            <div className="eyebrow">
              {t(
                "आयोजन संचार एवं अतिथि प्रबंधन प्लेटफ़ॉर्म",
                "Intelligent event communication & guest management platform",
              )}
            </div>
            <div className="line">✧❖✧</div>
            <h1>
              {t("हर निमंत्रण,", "Every invitation")}
              <br />
              {t("हर अतिथि के लिए", "deserves a special")}
              <br />
              {t("एक खास अनुभव।", "experience.")}
            </h1>
            <p>
              {t(
                "व्यक्तिगत निमंत्रण से लेकर अतिथियों के जवाब और रिमाइंडर तक, NimantranAI के साथ हर आयोजन को खास बनाएं।",
                "From sending personalized invitations to managing guest responses and event reminders, NimantranAI makes every celebration easier to organize and every guest feel special.",
              )}
            </p>
            <p>
              {t(
                "एक ही जगह पर निमंत्रण बनाएं, WhatsApp पर भेजें, RSVP देखें और अतिथियों के स्वागत की तैयारी करें।",
                "Create invitations, connect with guests on WhatsApp, manage RSVPs and coordinate check-in, all in one place.",
              )}
            </p>
            <div className="actions">
              {signup}
              <a className="outline" href="#guide">
                {t("कैसे काम करता है", "Explore How It Works")}
                <Play />
              </a>
            </div>
            <em>
              {t("एक प्लेटफ़ॉर्म। हर अवसर।", "One Platform. Every Occasion.")}
            </em>
          </div>
          <button
            className="art"
            aria-label={t("नमूना निमंत्रण खोलें", "Preview sample invitation")}
            onClick={() => preview(0)}
          />
        </section>
        <div className="wrap">
          <section id="events">
            <h2>
              {t(
                "हर अवसर के लिए एक स्मार्ट प्लेटफ़ॉर्म",
                "Every occasion. One intelligent platform.",
              )}
            </h2>
            <div className="four tiles">
              {occasions.map(([Icon, , , , , , , label, list], i) => (
                <article id={"event" + i} key={i}>
                  <div
                    style={{
                      backgroundImage: "url(/nimantran/tile" + i + ".webp)",
                    }}
                  />
                  <div>
                    <button onClick={() => preview(i)}>
                      <Icon />
                      {label}
                    </button>
                    {checklist(list)}
                  </div>
                </article>
              ))}
            </div>
          </section>
          <section id="features">
            <h2>
              {t(
                "निमंत्रण से स्वागत तक, हर अतिथि का विशेष ध्यान",
                "More than invitations. A complete guest experience.",
              )}
            </h2>
            <div className="features">
              {features.map(([Icon, label]) => (
                <div key={label}>
                  <Icon />
                  {label}
                </div>
              ))}
            </div>
          </section>
          <section id="guide">
            <h2>
              {t(
                "आयोजन कैसे करें",
                "How it works — Create, invite, manage, celebrate",
              )}
            </h2>
            <ol>
              {steps.map(([Icon, label], i) => (
                <li key={label}>
                  <b>{i + 1}</b>
                  <Icon />
                  {label}
                </li>
              ))}
            </ol>
          </section>
          <section id="about">
            <h3>
              {t(
                "आयोजन प्रबंधन के लिए एक संपूर्ण प्लेटफ़ॉर्म",
                "A powerful platform for seamless event management",
              )}
            </h3>
            {platform.map(([Icon, label]) => (
              <div key={label}>
                <Icon />
                {label}
              </div>
            ))}
          </section>
          <section className="solutions">
            <div>
              <h2>{t("हर ज़रूरत के लिए समाधान", "Solutions for every need")}</h2>
              <div className="four scenes">
                {[0, 2, 3, 1].map((i) => (
                  <button key={i} onClick={() => preview(i)}>
                    <span
                      style={{
                        backgroundImage: "url(/nimantran/scene" + i + ".webp)",
                      }}
                    />
                    <strong>{t(occasions[i][3], occasions[i][4])}</strong>
                    {occasions[i][9]}
                  </button>
                ))}
              </div>
            </div>
            <div className="guest">
              <button
                aria-label={t("नमूना देखें", "View example")}
                onClick={() => preview(0)}
              />
              <div>
                <h3>
                  {t("अतिथियों के लिए सरल अनुभव", "A smart guest experience")}
                </h3>
                {checklist(
                  t(
                    "डिजिटल निमंत्रण पाएं|मोबाइल से जवाब दें|WhatsApp रिमाइंडर पाएं|स्थान और समय देखें|QR पास से प्रवेश करें",
                    "Receive digital invitations|RSVP from your phone|Get WhatsApp reminders|Check event details and venue|Show your QR pass at entry",
                  ),
                )}
              </div>
            </div>
          </section>
          <section id="pricing">
            <h2>
              {t(
                "हर आयोजन के लिए सुविधाजनक प्लान",
                "Simple & flexible plans for every event",
              )}
            </h2>
            <PlanCatalog hindi={hindi} />
            <Link href={pricingHref}>
              {t("सभी प्लान की तुलना करें", "Compare available plans")} →
            </Link>
          </section>
          <section>
            <h2>{t("आपके लिए मुख्य लाभ", "Key benefits for you")}</h2>
            <div className="benefits">
              {benefits.map(([Icon, label]) => (
                <div key={label}>
                  <Icon />
                  {label}
                </div>
              ))}
            </div>
          </section>
          <section className="cta">
            <Flower2 />
            <div>
              <h3>
                {t(
                  "अपने अगले आयोजन के लिए तैयार हैं?",
                  "Ready to create your next memorable event?",
                )}
              </h3>
              {t(
                "NimantranAI के साथ हर अतिथि का स्वागत खास बनाएं।",
                "Bring guests closer and make every invitation special with NimantranAI.",
              )}
            </div>
            {signup}
            <Flower2 />
          </section>
          <section id="faq">
            <h2>{t("अक्सर पूछे जाने वाले सवाल", "Frequently asked questions")}</h2>
            <div>
              {faq.map(([q, a]) => (
                <details key={q}>
                  <summary>{q}</summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </section>
        </div>
      </main>
      <footer>
        <div className="wrap">
          <div className="bottom">
            <div>
              <strong>NimantranAI™</strong>
              <em>निमंत्रण AI</em>
              {t(
                "आयोजन संचार एवं अतिथि प्रबंधन",
                "Event communication & guest management",
              )}
            </div>
            {[
              [
                t("त्वरित लिंक", "Quick links"),
                [...links.slice(0, 2), ...links.slice(6, 8)],
              ],
              [t("आयोजन", "Event categories"), links.slice(2, 6)],
              [
                t("सहायता", "Support"),
                [
                  ["#guide", t("कैसे काम करता है", "How it works")],
                  ["#faq", t("सवाल-जवाब", "FAQs")],
                  links[8],
                ],
              ],
              [
                t("कानूनी जानकारी", "Legal"),
                [
                  ["/privacy", t("गोपनीयता नीति", "Privacy policy")],
                  ["/terms", t("नियम और शर्तें", "Terms & conditions")],
                ],
              ],
            ].map(([title, items]) => (
              <div key={String(title)}>
                <b>{String(title)}</b>
                {(items as string[][]).map(([url, label]) => (
                  <Link key={url} href={url}>
                    {label}
                  </Link>
                ))}
              </div>
            ))}
          </div>
          <small>© {new Date().getFullYear()} NimantranAI.in</small>
        </div>
      </footer>
      <dialog ref={dialog} aria-labelledby="sample">
        <button
          className="close"
          onClick={() => dialog.current?.close()}
          aria-label={t("बंद करें", "Close")}
        >
          <X />
        </button>
        <p>{t("नमूना निमंत्रण", "Sample invitation")}</p>
        <div className="four">
          {occasions.map(([Icon, h, e], i) => (
            <button
              key={e}
              aria-label={t(h, e)}
              aria-pressed={index === i}
              onClick={() => {
                setIndex(i);
                setAnswered(false);
              }}
            >
              <Icon />
            </button>
          ))}
        </div>
        <div
          className="photo"
          style={{ backgroundImage: "url(/nimantran/scene" + index + ".webp)" }}
        />
        <h3 id="sample">{t(occasions[index][5], occasions[index][6])}</h3>
        <p>{t("आप सादर आमंत्रित हैं।", "You are warmly invited.")}</p>
        {answered ? (
          <p role="status">
            <CheckCircle />
            {t("धन्यवाद! यह केवल डेमो है।", "Thank you! This is a demo only.")}
          </p>
        ) : (
          <button className="primary" onClick={() => setAnswered(true)}>
            {t("डेमो RSVP करें", "Try demo RSVP")}
          </button>
        )}
      </dialog>
    </div>
  );
}
