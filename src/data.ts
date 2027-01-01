export interface Experience {
  company: string;
  role: string;
  period: string;
  current?: boolean;
  summary?: string;
  description: string;
}

export interface Education {
  institution: string;
  degree: string;
  period: string;
  description: string;
}

export interface Project {
  id: string;
  n: string;
  title: string;
  subtitle: string;
  description: string;
  year: string;
  tags: string[];
  status?: string;
  image?: string;
  motion?: string;
  more?: string[];
  github?: string;
  demo?: string;
}

export interface MyProject {
  title: string;
  tagline: string;
  description: string;
  stack: string[];
  stars: string;
  link: string;
  image?: string;
  motion?: string;
  more?: string[];
}

export interface OpenSourceContribution {
  title: string;
  description: string;
  link: string;
}

export interface Blog {
  id: string;
  n: string;
  title: string;
  subtitle: string;
  date: string;
  readTime: string;
  tags: string[];
  excerpt: string;
  content: string;
  image?: string;
  motion?: string;
  substackUrl?: string;
  source?: string;
  href?: string;
}

export interface DataStructure {
  name: string;
  title: string;
  dateline: string;
  coords: string;
  shortBio: string;
  bio: string;
  profilePhoto: string;
  contact: {
    email: string;
    altEmail: string;
    location: string;
    github: string;
    linkedin: string;
    handbook: string;
    substack: string;
  };
  currently: { label: string; value: string; href?: string }[];
  experience: Experience[];
  education: Education[];
  projects: Project[];
  skills: Record<string, string[]>;
  myProjects: MyProject[];
  contributions: OpenSourceContribution[];
  blogs: Blog[];
  achievements: string[];
}

export const DATA: DataStructure = {
  name: "Panav Arpit Raaj",
  title: "Robotics Software Engineer",
  dateline: "Bangalore, Spring 2026",
  coords: "12.97° N · 77.59° E",
  shortBio: "Paranoid robotics engineer who enjoys pushing SOTA.",
  bio: "B.Tech from IIT Patna specializing in autonomous systems, SLAM, and computer vision. Gold Medalist at Inter IIT Tech 12.0. Captain of IIT Patna's Robocon team, highest score among IITs at ABU Robocon 2024. Karnataka Rank 8 in NSTSE. Building intelligent robots that navigate the real world.",
  profilePhoto: "https://media.licdn.com/dms/image/v2/D5603AQGCl7j-Me2BgA/profile-displayphoto-scale_200_200/B56Z0jA8LaJIAY-/0/1774408947635?e=1777507200&v=beta&t=2-Qd6e8dugygWKfj6WVyRCMCeBJxM9KBzRdkbPGl77Q",
  contact: {
    email: "praajarpit@gmail.com",
    altEmail: "panav.raaj@hotmail.com",
    location: "Bangalore, India",
    github: "github.com/Pana1v",
    linkedin: "linkedin.com/in/panavraaj",
    handbook: "https://panav.gitbook.io/robotics-handbook",
    substack: "https://substack.com/@panav1"
  },
  currently: [
    { label: "Currently", value: "Robotics Engineer Level II @ Eternal.ag" },
    { label: "Writing", value: "The Robotics Handbook — my field guide ↗", href: "https://panav.gitbook.io/robotics-handbook" },
    { label: "Reading", value: "Probabilistic Robotics, Thrun" }
  ],
  experience: [
    {
      company: "Eternal.ag",
      role: "Robotics Engineer Level II",
      period: "Jan 2026 — May 2026",
      current: true,
      summary: "GPU-accelerated mapping and navigation for greenhouse robots: under 40% CPU on a Jetson Orin, point clouds processed in 40 ms.",
      description: "Architecting a GPU-accelerated SLAM and navigation stack integrating Nav2 with SOTA mapping techniques, consuming <40% CPU on Jetson Orin. Automated per-robot extrinsic calibration (LiDAR-to-IMU, LiDAR-to-LiDAR). Setting up CI/CD pipelines with parameter snapshots in rosbags. Built a CUDA-accelerated pointcloud processing and deskewing node, cutting pipeline latency to 40ms."
    },
    {
      company: "10xConstruction.ai",
      role: "Robotics Software Apprentice",
      period: "Jul 2025 — Jan 2026",
      summary: "Localization and motion control for construction robots, plus a live telemetry viewer that cut peak CPU from 120% to 26%.",
      description: "Developed a swerve-drive motion model for the Nav2 MPPI Controller with steering-angle and speed limits for constrained-space navigation. Built ambiguity detection and ROI auto-initialization via genetic algorithm optimization to solve the kidnapped robot problem. Engineered a multi-modal EKF sensor fusion pipeline with 3D ICP for stable high-frequency localization. Created Lichtblick, a TypeScript/ROS2 visualization stack that cut peak compute from 120% to 26% vs Foxglove, with pose recovery and MoveIt2 support for browser/Android. Implemented real-time collision monitoring with <100ms latency using Behavior Trees and tuned MPPI parameters for narrow passage navigation. Owned the full 2D LiDAR pipeline from driver integration to filtering, processing, and planner-level usage."
    },
    {
      company: "Addverb Technologies",
      role: "Mobile Robotics Intern",
      period: "May 2024 — Aug 2024",
      summary: "Mapping and localization for mobile robots, using 2D LiDAR and low-cost cameras.",
      description: "Developed and tested localization and mapping algorithms for AMRs using 2D LiDAR, Intel RealSense, and monocular cameras in dynamic industrial environments. Implemented FLIRT and FALKO feature detection for robust LiDAR feature extraction and SLAM registration. Built graph optimization techniques with the IRIS LaMa framework for scalable localization accuracy."
    }
  ],
  education: [
    {
      institution: "Indian Institute of Technology (IIT), Patna",
      degree: "B.Tech in Electrical and Electronics Engineering",
      period: "2021 — 2025",
      description: "Specialized in Robotics and AI. Gold Medalist at Inter IIT Tech 12.0, and Inter IIT Tech lead for IIT Patna at 13.0. Captain of Robocon team, highest IIT score at ABU Robocon 2024. Founded and led IIT Patna's Rover Team for IRoC-U 2024."
    },
    {
      institution: "Clarence High School, Bangalore",
      degree: "Indian School Certificate (ISC)",
      period: "2019 — 2020",
      description: "95.5%. Karnataka Rank 8 in NSTSE (2020)."
    }
  ],
  projects: [
    {
      id: "egocentric-pipeline",
      n: "00",
      title: "Egocentric Data Pipeline",
      subtitle: "Freelance",
      description: "Built an egocentric data collection and processing pipeline that turns long first-person videos into structured, annotated sequences. Integrated HaMeR and WiLoR for hand tracking and MANO pose estimation, and optimized FastFoundationStereo for image-to-depth at 9x real-time. Automated video segmentation and prelabelling with locally hosted and API-based models, producing segment-level labels for task, subtask, difficulty, venue and confidence.",
      year: "2025 — 2026",
      tags: ["HaMeR", "WiLoR", "MANO", "FoundationStereo", "Prelabelling"],
      status: "Freelance",
    },
    {
      id: "intrinsic-ai",
      n: "11",
      title: "Intrinsic AI for Industry Challenge",
      subtitle: "Cable insertion with a robot arm",
      description: "Entered solo one week before the qualification deadline and benchmarked several policy and perception stacks. A ground-truth policy scored 285 of 300 and an OpenCV blob-clustering baseline 130 of 300. Also trained ResNet18 and U-Net perception models conditioned on tool pose, port identity and board pose, and tried Action Chunking Transformers and SmolVLA-style policies on limited data, documenting how they fail in scenes with several network cards.",
      year: "2026",
      tags: ["OpenCV", "ResNet18", "U-Net", "ACT", "SmolVLA"],
      image: "/writing/intrinsic-challenge-views.png",
      motion: "/writing/intrinsic-challenge-debug.png"
    },
    {
      id: "video-to-data",
      n: "12",
      title: "NVIDIA Video to Data Challenge",
      subtitle: "Egocentric pipeline track",
      description: "Built the whole pipeline for 20 egocentric videos: object reconstruction, pose and hand tracking, FlashCHORD policy training and Kaggle submissions. Over 23 submissions, policy AUC rose from 0.212 to 0.341, success from 0.05 to 0.20, and RPE fell from 20.1 to 12.6 cm. Object meshes improved from 0.583 to 0.370 CD-O using stereo depth, SAM 3.1 masks, SAM 3D Objects and render-and-compare tracking. Runs in rootless Podman, with FoundationPose fitted into 8 GB of GPU memory.",
      year: "2026",
      tags: ["FoundationPose", "FastFoundationStereo", "SAM 3.1", "FlashCHORD", "Podman"]
    },
    {
      id: "fft-localization",
      n: "10",
      title: "FFT Global Localization",
      subtitle: "Recovering a lost robot on a 2 km greenhouse map",
      description: "Developed 3D LiDAR global localization on CUDA and cuFFT, combined with visual place recognition, for greenhouse robots at Eternal.ag. It recovers the robot's pose in under 0.1 s across a 2 km greenhouse map.",
      year: "2026",
      tags: ["CUDA", "cuFFT", "3D LiDAR", "Place Recognition"]
    },
    {
      id: "leap",
      n: "01",
      title: "LEAP",
      subtitle: "Learning-Augmented Exact Optimization for Asymmetric Pick-and-Place Sequencing",
      description: "Formulated robotic pick-and-place sequencing as an asymmetric TSP with bin-dependent transition costs. Replaced MTZ subtour constraints with a CP-SAT Hamiltonian circuit formulation for 5-7x solver speedup. Designed LEAP (Learning-Enhanced Arc Pruning) using imitation-learned GNN logits to reduce decision variables from O(N\u00B2) to O(Nk). Achieved 17.5x speedup at N=200 with worst-case optimality gap of 0.06%.",
      year: "2025 — 2026",
      tags: ["PyTorch", "GAT", "CP-SAT", "Imitation Learning"],
      status: "Manuscript",
      image: "/projects/gnn-pipeline.svg"
    },
    {
      id: "barn-challenge",
      n: "02",
      title: "ICRA BARN Challenge 2026",
      subtitle: "Breadcrumb Explorer for Mapless Navigation",
      description: "Solo-developed a Breadcrumb Explorer architecture for mapless navigation without SLAM or laser odometry in dynamic obstacle fields. Achieved 0.3682/0.5 on the first IEEE ICRA submission, the highest score by an Indian team since 2022. Designed an odom-frame breadcrumb memory marking trajectories as tasty or stale. Validated across 300 randomly generated Gazebo courses with 76% goal-reach rate in zero-shot runs.",
      year: "2026",
      tags: ["ROS 2", "Nav2", "Gazebo", "Jackal"],
      status: "Active",
      image: "/projects/barn.png",
      motion: "/projects/barn-motion.gif"
    },
    {
      id: "openpi-dora",
      n: "03",
      title: "openpi-dora",
      subtitle: "DoRA Fine-Tuning for Robot Policies",
      description: "Bolted DoRA (Weight-Decomposed Low-Rank Adaptation) onto Physical Intelligence's openpi pi0.5 policy as a standalone overlay, keeping openpi itself an untouched pinned submodule. Reimplemented DoRA in Flax over Gemma's einsum projections and benchmarked against LoRA on the LIBERO manipulation suite: a slight edge for DoRA at rank 8 (92.0% vs 91.4%, winning 3 of 4 suites), roughly tied at rank 16.",
      year: "2026",
      tags: ["JAX/Flax", "LoRA/DoRA", "LIBERO", "openpi"],
      status: "Active",
      github: "https://github.com/Pana1v/openpi-dora",
      image: "/projects/openpi-dora-still.png",
      motion: "/projects/openpi-dora-motion.gif"
    },
    {
      id: "go-slam",
      n: "04",
      title: "GO-SLAM",
      subtitle: "Graph Optimization + Generalized ICP SLAM",
      description: "Built a complete SLAM system from scratch combining a GICP front-end, pose-graph back-end, and loop-closure detection. Implemented custom Levenberg-Marquardt solvers for both Generalized ICP alignment and global graph optimization without external libraries. Integrated with ROS 2 Humble using deskewed LiDAR from Polka, benchmarked on KITTI sequences.",
      year: "2024",
      tags: ["ROS 2", "GICP", "Pose Graph", "KITTI"],
      status: "Completed",
      github: "https://github.com/Pana1v/go-slam",
      image: "/projects/go-slam.png"
    },
    {
      id: "autonomous-nav-slam",
      n: "06",
      title: "Autonomous Nav & SLAM",
      subtitle: "B.Tech Thesis Project",
      description: "Architected a custom differential drive AMR from scratch with parametric URDF/Xacro, accurate inertia matrices, and collision geometries for Gazebo and hardware. Developed micro-ROS hardware interface on ESP32 bridging motor drivers and encoders with ros2_control for real-time velocity control. Implemented EKF sensor fusion.",
      year: "2024",
      tags: ["ROS 2", "Nav2", "Gazebo", "ESP32"],
      status: "Completed",
      github: "https://github.com/Pana1v",
      image: "/projects/btp-slam.jpg"
    },
    {
      id: "abu-robocon",
      n: "07",
      title: "ABU Robocon",
      subtitle: "Captain, IIT Patna",
      description: "Led 60+ students to the National Finals of ABU Robocon, one of only two IITs to qualify in Asia's largest robotics event. Achieved the highest score among IIT teams in 2024. Designed PCBs for motor control, sensor integration, and power management. Founded a 35-student team for ISRO Robotics Challenge 2024.",
      year: "2022 — 2024",
      tags: ["PCB", "Multi-Robot", "ROS", "Path Planning"],
      image: "/projects/robocon-robot.jpg",
      motion: "/gallery/robocon-2024.jpg"
    },
    {
      id: "flipkart-grid",
      n: "08",
      title: "Flipkart Grid Robotics",
      subtitle: "Computer Vision Pipeline",
      description: "Utilized Mistral LLM, GPT-2, Gemini, and PyTorch for product text extraction and image processing. Trained YOLOv11/v9 models with OpenCV to assess freshness indices of consumables. Implemented U-Net for segmentation and CNN for OCR.",
      year: "2024",
      tags: ["YOLO", "PyTorch", "U-Net"],
      status: "Completed"
    },
    {
      id: "lunar-minerals",
      n: "10",
      title: "Lunar Mineral Mapping",
      subtitle: "Inter IIT Tech 13.0, IIT Bombay",
      description: "Lunar spectrometry with data from Chandrayaan-2. Diffusion models turn the spectrometer's readings into maps of the minerals on the Moon. Built for Inter IIT Tech 13.0 at IIT Bombay, where I was the Inter IIT Tech lead for IIT Patna.",
      year: "2024",
      tags: ["Chandrayaan-2", "Diffusion Models", "Spectrometry"],
      status: "Completed"
    },
    {
      id: "rigbetel-inter-iit",
      n: "09",
      title: "RigBetel Labs",
      subtitle: "Inter IIT Tech Meet 13.0",
      description: "Implemented multi-robot mapping and localization using TurtleBot3 specification robots running ROS 2 Humble in a simulated environment. No-prep problem statement challenge.",
      year: "2024",
      tags: ["ROS 2", "Multi-Robot", "SLAM"]
    }
  ],
  skills: {
    "Languages": ["C/C++", "Python", "Bash", "TypeScript"],
    "Robot learning": ["Pi0/Pi0.5", "OpenPI", "DoRA", "LoRA", "LIBERO", "ACT"],
    "Vision and ML": ["PyTorch", "JAX/Flax", "OpenCV", "FoundationPose", "SAM 3.1", "FastFoundationStereo", "HaMeR", "WiLoR"],
    "Robotics": ["ROS 2", "Nav2", "SLAM", "3D global localization", "Behavior Trees", "MPPI", "Wheel and IMU fusion"],
    "Simulation": ["Isaac Sim", "Gazebo", "RViz2", "Foxglove/Lichtblick"],
    "Systems": ["CUDA", "Jetson Orin", "Docker", "Podman", "Linux", "ESP32", "KiCAD", "GitHub Actions", "GTest", "PyTest"]
  },
  myProjects: [
    {
      title: "Polka",
      tagline: "Multi-LiDAR fusion & pointcloud processing for ROS 2",
      description: "A ROS 2 multi-LiDAR fusion node that merges heterogeneous PointCloud2 and LaserScan streams into unified outputs with a single composable pipeline. Features per-source filtering, TF2-aligned fusion, optional CUDA acceleration, and IMU-based deskewing with per-source IMU overrides for articulated platforms. Supports ROS 2 Humble, Jazzy, Kilted, Lyrical and Rolling.",
      stack: ["C++", "ROS 2", "PCL", "CUDA"],
      stars: "\u2605 73",
      link: "https://github.com/polka-ros/polka",
      image: "/projects/polka-scan-merge.gif",
      motion: "/projects/polka-deskew-3d.gif",
      more: ["/projects/polka-voxel.gif", "/projects/polka-self-filter.gif"]
    }
  ],
  contributions: [
    {
      title: "Polka",
      description: "My own LiDAR fusion package, which I maintain. It is in the official ROS package index for Humble, Jazzy, Kilted, Lyrical and Rolling.",
      link: "https://github.com/polka-ros/polka"
    },
    {
      title: "Nav2 (Navigation2)",
      description: "Co-wrote a merged fix for the MPPI controller that blocks kinematic limit changes while a speed limit is active. Also built an OpenStreetMap graph loader for the route server and trajectory visualization for MPPI.",
      link: "https://github.com/ros-navigation/navigation2/pull/5832"
    },
    {
      title: "PlotJuggler",
      description: "Three merged fixes: layouts now load and save as UTF-8, keep their color maps, and reset to the default curve style correctly.",
      link: "https://github.com/PlotJuggler/PlotJuggler/pulls?q=is%3Apr+author%3APana1v+is%3Amerged"
    },
    {
      title: "Autonomous Vehicle Control Beginners Guide",
      description: "Two merged additions: a gradient descent path planner with a vehicle simulation, and a potential field map.",
      link: "https://github.com/ShisatoYano/AutonomousVehicleControlBeginnersGuide/pulls?q=is%3Apr+author%3APana1v+is%3Amerged"
    },
    {
      title: "ORB-SLAM3 ROS 2 Docker",
      description: "Merged fix that lets its FastTrack version save and load maps the same way ORB-SLAM3 does.",
      link: "https://github.com/suchetanrs/FastTrack/pull/1"
    }
  ],
  blogs: [
    {
      id: "deskew-lidar",
      n: "00",
      title: "To deskew LiDAR data or not?",
      subtitle: "An analysis on public datasets of why and when deskewing point clouds matters, and how polka does it compared with GLIM, rko_lio and LIO-SAM.",
      date: "Oct 2026",
      readTime: "Read on Substack",
      tags: ["LiDAR", "Point Clouds", "Polka"],
      excerpt: "An analysis on public datasets of why and when deskewing point clouds matters, and how polka does it compared with GLIM, rko_lio and LIO-SAM.",
      source: "Substack",
      href: "https://pana1v.substack.com/p/to-deskew-lidar-data-or-not",
      content: "",
      image: "/writing/deskew-cover.jpg",
      motion: "/writing/deskew-2.jpg"
    },
    {
      id: "intrinsic-challenge",
      n: "01",
      title: "A Journey Through the Intrinsic AI for Industry Challenge",
      subtitle: "A sprint through the final week before the deadline, iterating classical and alternative approaches first to dodge the data wall for imitation learning.",
      date: "May 2026",
      readTime: "Read on Substack",
      tags: ["Imitation Learning", "Manipulation"],
      excerpt: "A sprint through the final week before the deadline, iterating classical and alternative approaches first to dodge the data wall for imitation learning.",
      source: "Substack",
      href: "https://substack.com/@panav1/p-198501217",
      content: "",
      image: "/writing/intrinsic-challenge-debug.png",
      motion: "/writing/intrinsic-challenge-views.png"
    },
    {
      id: "robotics-handbook",
      n: "02",
      title: "The Ultimate Robotics Handbook",
      subtitle: "A living field guide to robotics, from kinematics and SLAM to controls and perception. Notes I keep adding to as I learn.",
      date: "Ongoing",
      readTime: "Read the handbook",
      tags: ["Reference", "Robotics"],
      excerpt: "A living field guide to robotics, from kinematics and SLAM to controls and perception. Notes I keep adding to as I learn.",
      source: "GitBook",
      href: "https://panav.gitbook.io/robotics-handbook",
      content: ""
    },
  ],
  achievements: [
    "Gold Medal at Inter IIT Tech 12.0 (Jaguar Land Rover Chiplet Challenge for ADAS Solutions)",
    "Karnataka Rank 8 in NSTSE 2020",
    "Top 0.5% in JEE Advanced 2021",
    "Captain of IIT Patna's Robocon team, highest IIT score at ABU Robocon 2024",
    "Highest score by an Indian team in IEEE ICRA BARN Challenge since 2022"
  ]
};
