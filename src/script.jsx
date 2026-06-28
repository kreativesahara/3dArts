import React from 'react'
import ReactDOM from 'react-dom/client'
import About from './views/About.jsx'
import Contact from './views/Contact.jsx'
import Playground from './views/Playground.jsx'
import App from './App.jsx'
import Layout from './components/Layout.jsx'
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import './index.css'


const router = createBrowserRouter([
  {
    path: "/",
    element: <Layout />,
    children: [
      {
        path: "/",
        element: <App />,
      },
      {
        path: "home",
        element: <App />,
      },
      {
        path: "playground",
        element: <Playground />,
      },
      {
        path: "about",
        element: <About />,
      },
      {
        path: "contact",
        element: <Contact />,
      },
    ],
  },
]);

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>,
)
