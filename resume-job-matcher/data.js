/*
 * Bundled data for Resume–Job Matcher: a hand-written skill taxonomy,
 * sample resumes, and sample (hand-labelled) job descriptions.
 * All people and companies are fictional, written for this demo.
 * Works in the browser (window.ResumeMatcherData) and Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ResumeMatcherData = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Skill taxonomy. `aliases` are alternative surface forms that count
   * as the same skill (JS = JavaScript, k8s = Kubernetes). Matching is
   * case-insensitive with strict boundaries, so "Java" never matches
   * inside "JavaScript" and "C" never matches inside "C++".
   * `aliasesOnly` skills are matched only via their aliases, because the
   * bare name is an ordinary English word ("go", "rest"). */
  var SKILLS = [
    /* Languages */
    { name: 'Python', category: 'Languages', aliases: [] },
    { name: 'JavaScript', category: 'Languages', aliases: ['js', 'ecmascript'] },
    { name: 'TypeScript', category: 'Languages', aliases: [] },
    { name: 'Java', category: 'Languages', aliases: [] },
    { name: 'C++', category: 'Languages', aliases: ['cpp'] },
    { name: 'C#', category: 'Languages', aliases: ['csharp', 'c sharp'] },
    { name: 'C', category: 'Languages', aliases: [] },
    { name: 'Go', category: 'Languages', aliases: ['golang'], aliasesOnly: true },
    { name: 'Rust', category: 'Languages', aliases: [] },
    { name: 'Kotlin', category: 'Languages', aliases: [] },
    { name: 'Swift', category: 'Languages', aliases: [] },
    { name: 'SQL', category: 'Languages', aliases: [] },
    { name: 'Bash', category: 'Languages', aliases: ['shell scripting'] },

    /* Frontend */
    { name: 'React', category: 'Frontend', aliases: ['react.js', 'reactjs'] },
    { name: 'Next.js', category: 'Frontend', aliases: ['nextjs'] },
    { name: 'Vue.js', category: 'Frontend', aliases: ['vue', 'vuejs'] },
    { name: 'HTML', category: 'Frontend', aliases: ['html5'] },
    { name: 'CSS', category: 'Frontend', aliases: ['css3'] },
    { name: 'Tailwind CSS', category: 'Frontend', aliases: ['tailwind'] },
    { name: 'Accessibility', category: 'Frontend', aliases: ['a11y', 'wcag'] },
    { name: 'Redux', category: 'Frontend', aliases: [] },

    /* Backend */
    { name: 'Node.js', category: 'Backend', aliases: ['nodejs', 'node'] },
    { name: 'Express', category: 'Backend', aliases: ['express.js', 'expressjs'] },
    { name: 'Django', category: 'Backend', aliases: [] },
    { name: 'FastAPI', category: 'Backend', aliases: [] },
    { name: 'Spring Boot', category: 'Backend', aliases: ['spring'] },
    { name: 'REST APIs', category: 'Backend', aliases: ['rest apis', 'rest api', 'restful api', 'restful apis', 'restful'], aliasesOnly: true },
    { name: 'GraphQL', category: 'Backend', aliases: [] },
    { name: 'Microservices', category: 'Backend', aliases: ['microservice'] },
    { name: 'System Design', category: 'Backend', aliases: ['systems design'] },
    { name: 'WebSockets', category: 'Backend', aliases: ['websocket'] },

    /* Data & ML */
    { name: 'Machine Learning', category: 'Data & ML', aliases: ['ml'] },
    { name: 'Deep Learning', category: 'Data & ML', aliases: [] },
    { name: 'NLP', category: 'Data & ML', aliases: ['natural language processing'] },
    { name: 'LLMs', category: 'Data & ML', aliases: ['llm', 'large language model', 'large language models'] },
    { name: 'RAG', category: 'Data & ML', aliases: ['retrieval-augmented generation', 'retrieval augmented generation'] },
    { name: 'Prompt Engineering', category: 'Data & ML', aliases: [] },
    { name: 'PyTorch', category: 'Data & ML', aliases: [] },
    { name: 'TensorFlow', category: 'Data & ML', aliases: [] },
    { name: 'scikit-learn', category: 'Data & ML', aliases: ['sklearn'] },
    { name: 'Hugging Face', category: 'Data & ML', aliases: ['huggingface'] },
    { name: 'Transformers', category: 'Data & ML', aliases: ['transformer models'] },
    { name: 'Vector Search', category: 'Data & ML', aliases: ['vector database', 'vector databases', 'faiss', 'pinecone'] },
    { name: 'MLOps', category: 'Data & ML', aliases: ['model deployment', 'ml pipelines'] },
    { name: 'pandas', category: 'Data & ML', aliases: [] },
    { name: 'NumPy', category: 'Data & ML', aliases: [] },
    { name: 'Statistics', category: 'Data & ML', aliases: ['statistical analysis'] },
    { name: 'A/B Testing', category: 'Data & ML', aliases: ['ab testing', 'a/b tests'] },
    { name: 'Data Visualization', category: 'Data & ML', aliases: ['data visualisation'] },
    { name: 'Excel', category: 'Data & ML', aliases: ['spreadsheets'] },
    { name: 'Tableau', category: 'Data & ML', aliases: [] },
    { name: 'Power BI', category: 'Data & ML', aliases: ['powerbi'] },
    { name: 'Apache Spark', category: 'Data & ML', aliases: ['spark'] },
    { name: 'Airflow', category: 'Data & ML', aliases: ['apache airflow'] },
    { name: 'dbt', category: 'Data & ML', aliases: [] },
    { name: 'ETL', category: 'Data & ML', aliases: ['etl pipelines', 'data pipelines'] },

    /* Databases */
    { name: 'PostgreSQL', category: 'Databases', aliases: ['postgres'] },
    { name: 'MongoDB', category: 'Databases', aliases: ['mongo'] },
    { name: 'Redis', category: 'Databases', aliases: [] },
    { name: 'Kafka', category: 'Databases', aliases: ['apache kafka'] },
    { name: 'Snowflake', category: 'Databases', aliases: [] },

    /* Cloud & DevOps */
    { name: 'AWS', category: 'Cloud & DevOps', aliases: ['amazon web services'] },
    { name: 'GCP', category: 'Cloud & DevOps', aliases: ['google cloud', 'google cloud platform'] },
    { name: 'Azure', category: 'Cloud & DevOps', aliases: ['microsoft azure'] },
    { name: 'Docker', category: 'Cloud & DevOps', aliases: ['containers', 'containerization'] },
    { name: 'Kubernetes', category: 'Cloud & DevOps', aliases: ['k8s'] },
    { name: 'Terraform', category: 'Cloud & DevOps', aliases: [] },
    { name: 'Ansible', category: 'Cloud & DevOps', aliases: [] },
    { name: 'CI/CD', category: 'Cloud & DevOps', aliases: ['continuous integration', 'continuous delivery', 'cicd'] },
    { name: 'GitHub Actions', category: 'Cloud & DevOps', aliases: [] },
    { name: 'Jenkins', category: 'Cloud & DevOps', aliases: [] },
    { name: 'Linux', category: 'Cloud & DevOps', aliases: [] },
    { name: 'Prometheus', category: 'Cloud & DevOps', aliases: [] },
    { name: 'Grafana', category: 'Cloud & DevOps', aliases: [] },
    { name: 'Firebase', category: 'Cloud & DevOps', aliases: [] },

    /* Mobile */
    { name: 'Android', category: 'Mobile', aliases: [] },
    { name: 'iOS', category: 'Mobile', aliases: [] },
    { name: 'React Native', category: 'Mobile', aliases: [] },
    { name: 'Flutter', category: 'Mobile', aliases: [] },

    /* Tools & Practices */
    { name: 'Git', category: 'Tools & Practices', aliases: [] },
    { name: 'Jest', category: 'Tools & Practices', aliases: [] },
    { name: 'Cypress', category: 'Tools & Practices', aliases: [] },
    { name: 'Playwright', category: 'Tools & Practices', aliases: [] },
    { name: 'Unit Testing', category: 'Tools & Practices', aliases: ['unit tests'] },
    { name: 'Test-Driven Development', category: 'Tools & Practices', aliases: ['tdd'] },
    { name: 'Agile', category: 'Tools & Practices', aliases: ['scrum'] },
    { name: 'Figma', category: 'Tools & Practices', aliases: [] }
  ];

  var SAMPLE_RESUMES = [
    {
      id: 'ml-engineer',
      name: 'Asha Verma',
      role: 'Machine Learning Engineer',
      text: 'Machine Learning Engineer with 4 years building production ML systems in Python. Trained and deployed deep learning models with PyTorch and Hugging Face transformers for NLP classification and document understanding. Built retrieval-augmented generation (RAG) features over a vector database, with prompt engineering and offline evaluation harnesses for LLM outputs. Strong scikit-learn, pandas and NumPy for feature engineering; SQL for training data. Owns MLOps: model deployment on AWS with Docker, experiment tracking, drift monitoring and A/B testing of model changes. Statistics background: hypothesis testing, confidence intervals, careful train/test splits. Mentored two junior engineers.'
    },
    {
      id: 'backend-engineer',
      name: 'Daniel Osei',
      role: 'Backend Engineer (Java)',
      text: 'Backend engineer with 6 years designing high-throughput services in Java and Spring Boot. Built REST APIs and event-driven microservices backed by PostgreSQL, Redis caching and Kafka streams processing millions of orders a day. Deep system design experience: rate limiting, idempotency, sharding and backpressure. Services run on Kubernetes with Docker, CI/CD pipelines and GitHub Actions. Strong SQL and database indexing; unit testing and integration tests as a habit. Previously C++ for a low-latency pricing component. Comfortable on Linux, reading heap dumps and tuning JVM garbage collection.'
    },
    {
      id: 'frontend-engineer',
      name: 'Mei Chen',
      role: 'Frontend Engineer',
      text: 'Frontend engineer with 5 years shipping accessible, fast web interfaces in TypeScript and React. Deep HTML and CSS, Tailwind CSS design systems, and Redux state management for complex dashboards. Built Next.js marketing and product surfaces with server rendering and careful bundle budgets. Accessibility specialist: WCAG audits, keyboard navigation, screen-reader testing. Tests with Jest and Cypress; component documentation in Figma handoff. Consumes REST APIs and GraphQL, cares about loading states, error boundaries and Core Web Vitals. Some Vue.js from an earlier role.'
    },
    {
      id: 'data-analyst',
      name: 'Priya Nair',
      role: 'Data Analyst',
      text: 'Data analyst with 3 years turning product data into decisions. Expert SQL across PostgreSQL and Snowflake; Python with pandas for analysis and automation. Builds Tableau and Power BI dashboards used weekly by product and marketing leads; Excel for ad-hoc stakeholder requests. Statistics: A/B testing design and readout, cohort and funnel analysis, regression basics with scikit-learn. Data visualization that non-technical audiences actually understand. Automated recurring reports with dbt models and scheduled Python jobs, cutting manual reporting time by 80 percent.'
    },
    {
      id: 'devops-engineer',
      name: 'Tomas Novak',
      role: 'DevOps / Platform Engineer',
      text: 'DevOps engineer with 7 years running cloud platforms on AWS. Kubernetes (k8s) clusters in production, Docker everywhere, Terraform for all infrastructure as code, Ansible for the legacy fleet. Built CI/CD with GitHub Actions and Jenkins; deployment frequency went from weekly to many times a day. Observability with Prometheus and Grafana, alerting that pages on symptoms not causes. Linux and Bash scripting daily; Python for automation tooling. Led migration from virtual machines to containers and cut cloud spend by a third. On-call lead for a payments platform.'
    },
    {
      id: 'mobile-engineer',
      name: 'Sara Lindqvist',
      role: 'Mobile Engineer',
      text: 'Mobile engineer with 5 years shipping consumer apps. Native Android in Kotlin and iOS in Swift, plus React Native for shared product surfaces. Offline-first sync, push notifications and in-app payments; Firebase for auth, crash reporting and remote config. Consumes REST APIs with careful caching and retry logic. CI/CD for mobile releases with automated screenshots and staged rollouts. Unit testing on both platforms; accessibility labels and dynamic type support. Published apps with over a million combined downloads and a 4.7 average rating.'
    },
    {
      id: 'fullstack-engineer',
      name: 'Jordan Blake',
      role: 'Full-Stack Engineer',
      text: 'Full-stack engineer with 5 years building web products end to end. TypeScript everywhere: React and Next.js on the frontend, Node.js with Express on the backend. PostgreSQL data modelling, Redis caching, GraphQL and REST APIs. Deployed on AWS with Docker and GitHub Actions CI/CD. HTML, CSS and Tailwind CSS for product UI; Jest and Playwright tests across the stack. Shipped billing, authentication and realtime collaboration features using WebSockets. Comfortable owning a feature from database schema to pixel, and talking directly with customers about what to build next.'
    },
    {
      id: 'data-engineer',
      name: 'Ken Watanabe',
      role: 'Data Engineer',
      text: 'Data engineer with 6 years building pipelines that feed analytics and ML teams. Python and SQL daily; Apache Spark for batch processing, Kafka for streaming ingestion, Airflow for orchestration. ETL and ELT into Snowflake with dbt transformations and data quality checks at every stage. Docker and Kubernetes on AWS for pipeline workloads; Terraform for warehouse infrastructure. Partnered with machine learning engineers on feature pipelines and training datasets. Cares about schema contracts, backfills, lineage and cost per terabyte processed.'
    }
  ];

  /* Sample jobs double as the hand-labelled evaluation set: for each job,
   * `relevantIds` is the set of sample resumes a human would shortlist and
   * `expectedBestId` is the single best fit. Labels were written from the
   * role intent before measuring the matcher; they are not tuned to the
   * output. The last job is deliberately ambiguous (see labelNote). */
  var SAMPLE_JOBS = [
    {
      id: 'job-ml',
      title: 'Machine Learning Engineer — NLP Platform',
      expectedBestId: 'ml-engineer',
      relevantIds: ['ml-engineer', 'data-analyst', 'data-engineer'],
      text: 'We are hiring a Machine Learning Engineer to build NLP features for document understanding. You will train deep learning models in PyTorch, fine-tune transformers with Hugging Face, and ship LLM features including retrieval-augmented generation over a vector database. Strong Python, scikit-learn, pandas and SQL required. You will own model deployment and MLOps on AWS with Docker, design offline evaluation and A/B testing, and apply statistics to decide whether a model change actually helps. Experience with prompt engineering for large language models is a plus.'
    },
    {
      id: 'job-backend',
      title: 'Senior Backend Engineer — Payments',
      expectedBestId: 'backend-engineer',
      relevantIds: ['backend-engineer', 'fullstack-engineer'],
      text: 'Senior Backend Engineer for a payments platform processing high transaction volumes. Deep Java and Spring Boot experience, designing REST APIs and microservices with PostgreSQL, Redis and Kafka. System design is core to the role: idempotency, consistency, rate limiting and failure isolation. Services deploy to Kubernetes via Docker and CI/CD pipelines. Strong SQL, unit testing discipline and Linux production debugging expected. C++ experience is welcome but not required.'
    },
    {
      id: 'job-frontend',
      title: 'Frontend Engineer — Design Systems',
      expectedBestId: 'frontend-engineer',
      relevantIds: ['frontend-engineer', 'fullstack-engineer'],
      text: 'Frontend Engineer to own our design system and product interfaces. Expert TypeScript, React, HTML and CSS; Tailwind CSS and Next.js in production. Accessibility is non-negotiable: WCAG compliance, keyboard flows and screen-reader testing. You will write Jest and Cypress tests, manage complex state with Redux, and integrate REST APIs and GraphQL. Figma fluency and an eye for performance budgets and Core Web Vitals will help you succeed.'
    },
    {
      id: 'job-data-analyst',
      title: 'Data Analyst — Product Analytics',
      expectedBestId: 'data-analyst',
      relevantIds: ['data-analyst', 'ml-engineer', 'data-engineer'],
      text: 'Data Analyst embedded with product teams. Expert SQL and Python with pandas; you will build Tableau and Power BI dashboards and answer ad-hoc questions in Excel. Statistics matter here: A/B testing design, cohort analysis and clear data visualization for non-technical stakeholders. Experience with Snowflake and dbt models is a strong plus. You will define metrics, challenge vanity numbers, and present findings that change roadmap decisions.'
    },
    {
      id: 'job-devops',
      title: 'DevOps Engineer — Cloud Platform',
      expectedBestId: 'devops-engineer',
      relevantIds: ['devops-engineer', 'backend-engineer'],
      text: 'DevOps Engineer to run our AWS platform. Kubernetes and Docker in production, Terraform for infrastructure as code, Ansible for configuration management. You will own CI/CD (GitHub Actions and Jenkins), observability with Prometheus and Grafana, and Linux systems at scale. Bash and Python automation expected. We value blameless on-call, cost awareness and deployment safety: canary releases, rollbacks and clear runbooks.'
    },
    {
      id: 'job-mobile',
      title: 'Mobile Engineer — Consumer App',
      expectedBestId: 'mobile-engineer',
      relevantIds: ['mobile-engineer', 'frontend-engineer'],
      text: 'Mobile Engineer for a consumer app with millions of users. Native Android with Kotlin and iOS with Swift; React Native experience for shared screens is a plus. You will build offline-first features, push notifications and payments, integrate REST APIs, and use Firebase for auth and crash reporting. Mobile CI/CD, staged rollouts and unit testing are part of the job. Accessibility and app-store rating quality matter to us.'
    },
    {
      id: 'job-fullstack',
      title: 'Full-Stack Engineer — SaaS Product',
      expectedBestId: 'fullstack-engineer',
      relevantIds: ['fullstack-engineer', 'frontend-engineer', 'backend-engineer'],
      text: 'Full-Stack Engineer to ship customer-facing SaaS features end to end. TypeScript across React and Next.js frontends and Node.js with Express backends. PostgreSQL schema design, Redis caching, GraphQL and REST APIs. HTML, CSS and Tailwind CSS for polished UI; Jest and Playwright testing. Deployed on AWS with Docker and GitHub Actions. WebSockets experience for realtime features is a plus. You will own features from database to deployment.'
    },
    {
      id: 'job-ai-product',
      title: 'AI Product Engineer — LLM Features (ambiguous by design)',
      expectedBestId: 'fullstack-engineer',
      relevantIds: ['fullstack-engineer', 'ml-engineer', 'frontend-engineer'],
      labelNote: 'Deliberately tricky: the hiring intent is a product engineer who ships LLM features in a web app (React/TypeScript/Node.js day to day), but the text repeats LLM/RAG vocabulary heavily, which lexical matching may overweight versus the ML resume.',
      text: 'AI Product Engineer to ship LLM features inside our web product. Day to day this is a product engineering role: React, TypeScript and Node.js, building the interfaces and APIs customers touch. You will integrate large language models, build retrieval-augmented generation (RAG) over a vector database, and iterate on prompt engineering with careful LLM evaluation. Python for LLM prototyping and evaluation scripts; Docker and AWS for deployment. You should understand LLM failure modes, RAG retrieval quality, prompt versioning and LLM cost/latency trade-offs, and be able to explain LLM behaviour to product managers. Most of your shipped code, though, is product code: TypeScript services, React screens and REST APIs.'
    }
  ];

  return {
    SKILLS: SKILLS,
    SAMPLE_RESUMES: SAMPLE_RESUMES,
    SAMPLE_JOBS: SAMPLE_JOBS,
    /* The labelled evaluation set is the sample jobs themselves. */
    LABELLED_JOBS: SAMPLE_JOBS
  };
});
