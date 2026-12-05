import { User, Attempt } from "@/types";
import { buildPermissionsMap } from "./constants";

const ALL_TRUE = buildPermissionsMap(true);
const ALL_FALSE = buildPermissionsMap(false);

export const INITIAL_USERS: User[] = [
  {
    id: 1,
    email: "admin@gmail.com",
    role: "admin",
    status: true,
    password: "admin",
    last_login: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
    ...ALL_TRUE,
  },
  {
    id: 2,
    email: "user@gmail.com",
    role: "crew",
    status: true,
    password: "user",
    last_login: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
    ...ALL_TRUE,
  },
  {
    id: 3,
    email: "admin@miplsolns.com",
    role: "admin",
    status: true,
    password: "password123",
    last_login: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
    ...ALL_TRUE,
  },
  {
    id: 4,
    email: "john.trainee@gmail.com",
    role: "crew",
    status: true,
    password: "password123",
    last_login: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
    ...ALL_TRUE,
    node_information_allowed: false,
    node_animation_mode_allowed: false,
    machine_room_allowed: false,
    machine_room_1_allowed: false,
    machine_room_2_allowed: false,
  },
  {
    id: 5,
    email: "sarah.engineer@gmail.com",
    role: "crew",
    status: true,
    password: "password123",
    last_login: new Date(Date.now() - 1000 * 60 * 360).toISOString(),
    ...ALL_TRUE,
  },
  {
    id: 6,
    email: "alex.fieldtech@gmail.com",
    role: "crew",
    status: true,
    password: "password123",
    last_login: new Date(Date.now() - 1000 * 60 * 1440).toISOString(),
    ...ALL_TRUE,
    exterior_under_frame_view_allowed: false,
    starting_procedure_allowed: false,
    starting_procedure_mode_allowed: false,
    machine_room_allowed: false,
    machine_room_1_allowed: false,
    machine_room_2_allowed: false,
  },
  {
    id: 7,
    email: "vikram.officer@gmail.com",
    role: "crew",
    status: false,
    password: "password123",
    last_login: null,
    ...ALL_FALSE,
    interior_module_allowed: true,
    cab_familiarization_allowed: true,
  },
];

export const INITIAL_ATTEMPTS: Attempt[] = [];
